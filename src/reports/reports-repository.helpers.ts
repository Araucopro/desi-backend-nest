import { EntityManager, Repository } from 'typeorm';
import {
  CashMovement,
  CashMovementStatus,
  CashMovementType,
} from '../cash-registers/entities/cash-movement.entity';
import { CashRegister } from '../cash-registers/entities/cash-register.entity';
import {
  CashRegisterSession,
  CashRegisterSessionStatus,
} from '../cash-registers/entities/cash-register-session.entity';
import { DteDocument } from '../dte/entities/dte-document.entity';
import {
  FinancialMovement,
  FinancialMovementCategory,
} from '../financial-movements/entities/financial-movement.entity';
import { StoreProduct } from '../relations/storeproduct/entities/storeproduct.entity';
import { Sale, SaleStatus, SaleType } from '../sales/entities/sale.entity';
import { CountTotalAggregate, FinancialMovementRow } from './report-helpers';

export async function aggregateMovements(
  repo: Repository<FinancialMovement>,
  start: Date,
  end: Date,
  storeId?: string,
): Promise<FinancialMovementRow[]> {
  const qb = repo
    .createQueryBuilder('movement')
    .select('EXTRACT(MONTH FROM movement.date)', 'month')
    .addSelect('movement.category', 'category')
    .addSelect('movement.direction', 'direction')
    .addSelect('movement.taxCredit', 'taxCredit')
    .addSelect('movement.acceptedForTax', 'acceptedForTax')
    .addSelect('COALESCE(SUM(movement.amount), 0)', 'total')
    .addSelect('COALESCE(SUM(movement.taxAmount), 0)', 'taxTotal')
    .where('movement.date >= :start AND movement.date < :end', {
      start: start.toISOString(),
      end: end.toISOString(),
    });

  if (storeId) {
    qb.andWhere('movement.storeID = :storeId', { storeId });
  }

  return qb
    .groupBy('month')
    .addGroupBy('movement.category')
    .addGroupBy('movement.direction')
    .addGroupBy('movement.taxCredit')
    .addGroupBy('movement.acceptedForTax')
    .getRawMany();
}

/**
 * Agregado anual del ledger con alcance tenant/tiendas explícito (como
 * `fetchMonthlyMovements` del Diario). Agrupa además por tienda para
 * poder calcular el PPM por tienda (cada tienda tiene su propia tasa
 * guardada en Store.ppmRate). Reutiliza el mismo shape de fila que
 * `aggregateMovements` para alimentar `buildIncomeStatementReport`.
 */
export async function aggregateYearMovements(
  repo: Repository<FinancialMovement>,
  tenantID: string,
  start: Date,
  end: Date,
  storeIDs?: string[],
): Promise<FinancialMovementRow[]> {
  const qb = repo
    .createQueryBuilder('movement')
    .select('EXTRACT(MONTH FROM movement.date)', 'month')
    .addSelect('movement.storeID', 'storeID')
    .addSelect('movement.category', 'category')
    .addSelect('movement.direction', 'direction')
    .addSelect('movement.taxCredit', 'taxCredit')
    .addSelect('movement.acceptedForTax', 'acceptedForTax')
    .addSelect('COALESCE(SUM(movement.amount), 0)', 'total')
    .addSelect('COALESCE(SUM(movement.taxAmount), 0)', 'taxTotal')
    .where('movement.tenantID = :tenantID', { tenantID })
    .andWhere('movement.date >= :start AND movement.date < :end', {
      start: start.toISOString(),
      end: end.toISOString(),
    });

  if (storeIDs) {
    if (storeIDs.length === 0) {
      return [];
    }
    qb.andWhere('movement.storeID IN (:...storeIDs)', { storeIDs });
  }

  return qb
    .groupBy('month')
    .addGroupBy('movement.storeID')
    .addGroupBy('movement.category')
    .addGroupBy('movement.direction')
    .addGroupBy('movement.taxCredit')
    .addGroupBy('movement.acceptedForTax')
    .getRawMany();
}

/**
 * Valor de la mercadería a costo por tienda: Σ(stock × priceCost) de
 * StoreProduct (el stock es el read model derivado de
 * InventoryMovements, igual que en el resto del back).
 */
export async function aggregateInventoryValue(
  repo: Repository<StoreProduct>,
  tenantID: string,
  storeIDs?: string[],
): Promise<Array<{ storeID: string; total: number }>> {
  const qb = repo
    .createQueryBuilder('storeProduct')
    .select('storeProduct.storeID', 'storeID')
    .addSelect(
      'COALESCE(SUM(storeProduct.stock * storeProduct.priceCost), 0)',
      'total',
    )
    .where('storeProduct.tenantID = :tenantID', { tenantID });

  if (storeIDs) {
    if (storeIDs.length === 0) {
      return [];
    }
    qb.andWhere('storeProduct.storeID IN (:...storeIDs)', { storeIDs });
  }

  const rows = await qb
    .groupBy('storeProduct.storeID')
    .getRawMany<{ storeID: string; total: string }>();

  return rows.map((row) => ({
    storeID: row.storeID,
    total: Number(row.total ?? 0),
  }));
}

/**
 * Caja: efectivo esperado de las sesiones de caja ABIERTAS (fondo inicial
 * + movimientos POSTED), con la misma fórmula del arqueo
 * (`buildSnapshot` en cash-closings). Las sesiones cerradas ya no tienen
 * efectivo en caja: su dinero se trasladó o depositó.
 */
export async function fetchCajaTotal(
  manager: EntityManager,
  tenantID: string,
  storeIDs?: string[],
): Promise<number> {
  if (storeIDs && storeIDs.length === 0) {
    return 0;
  }

  const qb = manager
    .getRepository(CashRegisterSession)
    .createQueryBuilder('session')
    .innerJoin(
      CashRegister,
      'register',
      'register.cashRegisterID = session.cashRegisterID',
    )
    .leftJoin(
      CashMovement,
      'movement',
      'movement.sessionID = session.sessionID AND movement.status = :posted',
      { posted: CashMovementStatus.POSTED },
    )
    .select('session.sessionID', 'sessionID')
    .addSelect('session.openingBalance', 'openingBalance')
    .addSelect(
      `COALESCE(SUM(CASE WHEN movement.type = :cashIn THEN movement.amount WHEN movement.type = :cashOut THEN -movement.amount ELSE 0 END), 0)`,
      'net',
    )
    .where('session.tenantID = :tenantID', { tenantID })
    .andWhere('session.status = :open', {
      open: CashRegisterSessionStatus.OPEN,
    })
    .setParameters({
      cashIn: CashMovementType.CASH_IN,
      cashOut: CashMovementType.CASH_OUT,
    })
    .groupBy('session.sessionID')
    .addGroupBy('session.openingBalance');

  if (storeIDs) {
    qb.andWhere('register.storeID IN (:...storeIDs)', { storeIDs });
  }

  const rows = await qb.getRawMany<{
    sessionID: string;
    openingBalance: string;
    net: string;
  }>();

  return rows.reduce(
    (acc, row) => acc + Number(row.openingBalance ?? 0) + Number(row.net ?? 0),
    0,
  );
}

export async function aggregateDteCountAndTotal(
  repo: Repository<DteDocument>,
  startIso: string,
  endIso: string,
  storeId?: string,
): Promise<CountTotalAggregate> {
  const qb = repo
    .createQueryBuilder('document')
    .select(
      'COALESCE(SUM(CASE WHEN document.documentType = 61 THEN -document.total ELSE document.total END),0)',
      'total',
    )
    .addSelect(
      'COALESCE(SUM(CASE WHEN document.documentType IS DISTINCT FROM 61 THEN 1 ELSE 0 END),0)',
      'count',
    )
    .where('document.createdAt >= :start AND document.createdAt < :end', {
      start: startIso,
      end: endIso,
    })
    .andWhere("document.status = 'EMITIDO'")
    .andWhere('document.documentType IS DISTINCT FROM 52');

  if (storeId) qb.andWhere('document.storeID = :storeId', { storeId });

  const raw =
    (await qb.getRawOne<{
      count?: string | number;
      total?: string | number;
    }>()) ?? {};
  return { count: Number(raw.count || 0), total: Number(raw.total || 0) };
}

export async function aggregateSaleNoteCountAndTotal(
  repo: Repository<Sale>,
  startIso: string,
  endIso: string,
  storeId?: string,
): Promise<CountTotalAggregate> {
  const qb = repo
    .createQueryBuilder('sale')
    .select('COUNT(sale.saleID)', 'count')
    .addSelect('COALESCE(SUM(sale.total),0)', 'total')
    .where('sale.createdAt >= :start AND sale.createdAt < :end', {
      start: startIso,
      end: endIso,
    })
    .andWhere('sale.status = :status', { status: SaleStatus.EMITIDA })
    .andWhere('sale.saleType = :saleType', {
      saleType: SaleType.NOTA_VENTA,
    });

  if (storeId) qb.andWhere('sale.storeID = :storeId', { storeId });

  const raw =
    (await qb.getRawOne<{
      count?: string | number;
      total?: string | number;
    }>()) ?? {};
  return { count: Number(raw.count || 0), total: Number(raw.total || 0) };
}

export async function fetchDtePaymentBreakdown(
  repo: Repository<DteDocument>,
  from: string,
  to: string,
  storeId?: string,
): Promise<Array<Record<string, unknown>>> {
  const qb = repo
    .createQueryBuilder('document')
    .select('document.fmaPago', 'key')
    .addSelect(
      'SUM(CASE WHEN document.documentType = 61 THEN -document.total ELSE document.total END)',
      'total',
    )
    .addSelect(
      'SUM(CASE WHEN document.documentType IS DISTINCT FROM 61 THEN 1 ELSE 0 END)',
      'count',
    )
    .where('document.createdAt >= :from AND document.createdAt < :to', {
      from,
      to,
    })
    .andWhere("document.status = 'EMITIDO'")
    .andWhere('document.documentType IS DISTINCT FROM 52');

  if (storeId) {
    qb.andWhere('document.storeID = :storeId', { storeId });
  }

  return qb.groupBy('document.fmaPago').getRawMany();
}

export async function fetchDteStatusBreakdown(
  repo: Repository<DteDocument>,
  from: string,
  to: string,
  storeId?: string,
): Promise<Array<Record<string, unknown>>> {
  const qb = repo
    .createQueryBuilder('document')
    .select('document.status', 'key')
    .addSelect(
      'SUM(CASE WHEN document.documentType = 61 THEN -document.total ELSE document.total END)',
      'total',
    )
    .addSelect(
      'SUM(CASE WHEN document.documentType IS DISTINCT FROM 61 THEN 1 ELSE 0 END)',
      'count',
    )
    .where('document.createdAt >= :from AND document.createdAt < :to', {
      from,
      to,
    })
    .andWhere('document.documentType IS DISTINCT FROM 52');

  if (storeId) {
    qb.andWhere('document.storeID = :storeId', { storeId });
  }

  return qb.groupBy('document.status').getRawMany();
}

export async function fetchSalePaymentBreakdown(
  repo: Repository<Sale>,
  from: string,
  to: string,
  storeId?: string,
): Promise<Array<Record<string, unknown>>> {
  const qb = repo
    .createQueryBuilder('sale')
    .select('sale.fmaPago', 'key')
    .addSelect('COUNT(sale.saleID)', 'count')
    .addSelect('SUM(sale.total)', 'total')
    .where('sale.createdAt >= :from AND sale.createdAt < :to', {
      from,
      to,
    })
    .andWhere('sale.status = :status', { status: SaleStatus.EMITIDA })
    .andWhere('sale.saleType = :saleType', {
      saleType: SaleType.NOTA_VENTA,
    });

  if (storeId) {
    qb.andWhere('sale.storeID = :storeId', { storeId });
  }

  return qb.groupBy('sale.fmaPago').getRawMany();
}

export async function fetchSaleStatusBreakdown(
  repo: Repository<Sale>,
  from: string,
  to: string,
  storeId?: string,
): Promise<Array<Record<string, unknown>>> {
  const qb = repo
    .createQueryBuilder('sale')
    .select('sale.status', 'key')
    .addSelect('COUNT(sale.saleID)', 'count')
    .addSelect('SUM(sale.total)', 'total')
    .where('sale.createdAt >= :from AND sale.createdAt < :to', {
      from,
      to,
    })
    .andWhere('sale.status = :status', { status: SaleStatus.EMITIDA })
    .andWhere('sale.saleType = :saleType', {
      saleType: SaleType.NOTA_VENTA,
    });

  if (storeId) {
    qb.andWhere('sale.storeID = :storeId', { storeId });
  }

  return qb.groupBy('sale.status').getRawMany();
}

export async function fetchDocumentList(
  repo: Repository<DteDocument>,
  from: string,
  to: string,
  storeId: string | undefined,
  takeCount: number,
): Promise<[DteDocument[], number]> {
  const qb = repo
    .createQueryBuilder('document')
    .leftJoinAndSelect('document.store', 'store')
    .where('document.createdAt >= :from AND document.createdAt < :to', {
      from,
      to,
    })
    .andWhere('document.documentType IS DISTINCT FROM 52');

  if (storeId) qb.andWhere('document.storeID = :storeId', { storeId });

  return qb
    .orderBy('document.createdAt', 'DESC')
    .skip(0)
    .take(takeCount)
    .getManyAndCount();
}

export async function fetchSaleNoteList(
  repo: Repository<Sale>,
  from: string,
  to: string,
  storeId: string | undefined,
  takeCount: number,
): Promise<[Sale[], number]> {
  const qb = repo
    .createQueryBuilder('sale')
    .leftJoinAndSelect('sale.store', 'store')
    .leftJoinAndSelect('sale.items', 'items')
    .where('sale.createdAt >= :from AND sale.createdAt < :to', {
      from,
      to,
    })
    .andWhere('sale.status = :status', { status: SaleStatus.EMITIDA })
    .andWhere('sale.saleType = :saleType', {
      saleType: SaleType.NOTA_VENTA,
    });

  if (storeId) qb.andWhere('sale.storeID = :storeId', { storeId });

  return qb
    .orderBy('sale.createdAt', 'DESC')
    .skip(0)
    .take(takeCount)
    .getManyAndCount();
}

export async function fetchMonthlyMovements(
  repo: Repository<FinancialMovement>,
  tenantID: string,
  start: Date,
  end: Date,
  storeIDs?: string[],
  category?: FinancialMovementCategory,
): Promise<FinancialMovement[]> {
  const qb = repo
    .createQueryBuilder('movement')
    .where('movement.tenantID = :tenantID', { tenantID })
    .andWhere('movement.date >= :start AND movement.date < :end', {
      start: start.toISOString(),
      end: end.toISOString(),
    });

  if (storeIDs) {
    if (storeIDs.length === 0) {
      qb.andWhere('1 = 0');
    } else {
      qb.andWhere('movement.storeID IN (:...storeIDs)', { storeIDs });
    }
  }

  if (category) {
    qb.andWhere('movement.category = :category', { category });
  }

  return qb
    .orderBy('movement.date', 'DESC')
    .addOrderBy('movement.createdAt', 'DESC')
    .getMany();
}
