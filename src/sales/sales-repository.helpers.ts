import { NotFoundException } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { isUniqueViolation } from '../common/utils/db-errors.util';
import { Payment } from '../cash-registers/entities/payment.entity';
import { Store } from '../stores/entities/store.entity';
import { ListSalesQueryDto } from './dto/list-sales.query.dto';
import { SaleItem } from './entities/sale-item.entity';
import { Sale, SaleStatus } from './entities/sale.entity';
import { SaleFolioCounter } from './entities/sale-folio-counter.entity';
import {
  PreparedSale,
  PreparedSaleItem,
  SaleCommerceSummary,
} from './sales.types';
import { ProductVariation } from '../products/entities/product-variation.entity';
import { CommerceOrder } from '../commerce/entities/commerce-order.entity';
import { applyOwnershipScope } from '../common/authorization/apply-ownership-scope';
import { PermissionScope } from '../roles/entities/role-permission.entity';

type Ownership = { scope: PermissionScope; ownerId: string };

export async function findStoreById(
  manager: EntityManager,
  storeID: string,
): Promise<Store> {
  const store = await manager.findOne(Store, {
    where: { storeID },
  });
  if (!store) {
    throw new NotFoundException(`Tienda con ID ${storeID} no encontrada`);
  }
  return store;
}

export async function findSaleByIdempotencyKey(
  manager: EntityManager,
  idempotencyKey: string,
): Promise<Sale | null> {
  return manager.getRepository(Sale).findOne({
    where: { idempotencyKey },
  });
}

export async function loadSale(
  manager: EntityManager,
  saleID: string,
  storeID?: string,
  ownership?: Ownership,
): Promise<Sale> {
  if (!ownership) {
    const sale = await manager.getRepository(Sale).findOne({
      where: storeID ? { saleID, store: { storeID } } : { saleID },
      relations: ['items', 'store', 'dteDocument'],
    });
    if (!sale)
      throw new NotFoundException(`Venta con ID ${saleID} no encontrada`);
    return (await attachSalePayments(manager, [sale]))[0];
  }
  const repository = manager.getRepository(Sale);
  const qb = repository
    .createQueryBuilder('sale')
    .leftJoinAndSelect('sale.items', 'items')
    .leftJoinAndSelect('sale.store', 'store')
    .leftJoinAndSelect('sale.dteDocument', 'dteDocument')
    .where('sale.saleID = :saleID', { saleID });
  if (storeID) qb.andWhere('sale.storeID = :storeID', { storeID });
  if (ownership)
    applyOwnershipScope(qb, 'sale', ownership.scope, ownership.ownerId);
  const sale = await qb.getOne();
  if (!sale) {
    throw new NotFoundException(`Venta con ID ${saleID} no encontrada`);
  }
  return (await attachSalePayments(manager, [sale]))[0];
}

async function attachSalePayments(
  manager: EntityManager,
  sales: Sale[],
): Promise<Sale[]> {
  if (!sales.length) return sales;

  const payments = await manager.getRepository(Payment).find({
    where: { saleID: In(sales.map((sale) => sale.saleID)) },
    relations: ['paymentMethod'],
    order: { paidAt: 'ASC', createdAt: 'ASC' },
  });
  const paymentsBySaleID = new Map<string, Payment[]>();

  for (const payment of payments) {
    const salePayments = paymentsBySaleID.get(payment.saleID) ?? [];
    salePayments.push(payment);
    paymentsBySaleID.set(payment.saleID, salePayments);
  }

  for (const sale of sales) {
    sale.payments = paymentsBySaleID.get(sale.saleID) ?? [];
  }

  return sales;
}

/** Reads metadata for already authorized sales, on the same tenant transaction. */
export async function loadSaleCommerce(
  manager: EntityManager,
  sales: Sale[],
  includeCustomer = false,
): Promise<Map<string, SaleCommerceSummary>> {
  if (!sales.length) return new Map();
  const orders = await manager.getRepository(CommerceOrder).find({
    where: { saleID: In(sales.map((sale) => sale.saleID)) },
    select: includeCustomer
      ? ['saleID', 'paymentProvider', 'isTest', 'customerDetails']
      : ['saleID', 'paymentProvider', 'isTest'],
  });
  return new Map(
    orders.map((order) => [
      order.saleID,
      {
        origin: 'WEB' as const,
        paymentProvider: order.paymentProvider,
        isTest: order.isTest,
        ...(includeCustomer && order.customerDetails
          ? { customerDetails: order.customerDetails }
          : {}),
      },
    ]),
  );
}

export async function loadSaleItemVariants(manager: EntityManager, sale: Sale) {
  const items = sale.items ?? [];
  if (!items.length) return items;
  const variants = await manager.getRepository(ProductVariation).find({
    where: {
      variationID: In([...new Set(items.map((item) => item.variationID))]),
    },
    select: ['variationID', 'variation', 'subVariation'],
  });
  const byID = new Map(variants.map((variant) => [variant.variationID, variant]));
  return items.map((item) => ({
    ...item,
    size: byID.get(item.variationID)?.variation ?? null,
    color: byID.get(item.variationID)?.subVariation ?? null,
  }));
}

export async function nextSaleFolio(
  manager: EntityManager,
  storeID: string,
  tenantID: string | undefined,
): Promise<number> {
  let counter = await manager.findOne(SaleFolioCounter, {
    where: { storeID },
    lock: { mode: 'pessimistic_write' },
  });

  if (!counter) {
    try {
      counter = await manager.save(
        manager.create(SaleFolioCounter, {
          tenantID,
          storeID,
          currentFolio: 0,
        }),
      );
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      counter = await manager.findOne(SaleFolioCounter, {
        where: { storeID },
        lock: { mode: 'pessimistic_write' },
      });
      if (!counter) throw error;
    }
  }

  counter.currentFolio += 1;
  await manager.save(counter);
  return counter.currentFolio;
}

export async function findSaleForConversion(
  manager: EntityManager,
  saleID: string,
  storeID: string,
): Promise<Sale | null> {
  const sale = await manager.getRepository(Sale).findOne({
    where: { saleID, store: { storeID } },
    lock: { mode: 'pessimistic_write' },
  });

  if (!sale) {
    return null;
  }

  // La relación dteDocument se carga después del lock para evitar FOR UPDATE
  // sobre el lado nullable del outer join.
  return manager.getRepository(Sale).findOne({
    where: { saleID, store: { storeID } },
    relations: ['dteDocument'],
  });
}

export async function listSales(
  manager: EntityManager,
  storeID: string,
  query: ListSalesQueryDto,
  ownership?: Ownership,
): Promise<{ sales: Sale[]; total: number }> {
  const page = query.page ?? 1;
  const limit = query.limit ?? 50;

  const qb = manager
    .getRepository(Sale)
    .createQueryBuilder('sale')
    .leftJoinAndSelect('sale.items', 'items')
    .leftJoinAndSelect('sale.store', 'store')
    .leftJoinAndSelect('sale.dteDocument', 'dteDocument')
    .where('sale.storeID = :storeID', { storeID });
  if (ownership)
    applyOwnershipScope(qb, 'sale', ownership.scope, ownership.ownerId);

  if (query.saleType) {
    qb.andWhere('sale.saleType = :saleType', {
      saleType: query.saleType,
    });
  }
  if (query.status) {
    qb.andWhere('sale.status = :status', { status: query.status });
  }
  if (query.from) {
    qb.andWhere('sale.createdAt >= :from', { from: query.from });
  }
  if (query.to) {
    qb.andWhere('sale.createdAt < :to', { to: query.to });
  }

  const [sales, total] = await qb
    .orderBy('sale.createdAt', 'DESC')
    .skip((page - 1) * limit)
    .take(limit)
    .getManyAndCount();

  await attachSalePayments(manager, sales);

  return { sales, total };
}

export type CreateSaleEntityInput = {
  saleID: string;
  tenantID: string | undefined;
  storeID: string;
  userID: string;
  impersonatedBy?: string | null;
  saleType: PreparedSale['saleType'];
  status: SaleStatus;
  fmaPago: PreparedSale['fmaPago'];
  folio: number | null;
  issueDate: Date;
  receiver: PreparedSale['receiver'];
  clientID?: string | null;
  cashRegisterSessionID?: string | null;
  subtotal: number;
  discount: number;
  netTotal: number;
  taxTotal: number;
  total: number;
  cogsTotal: number;
  dteDocumentID?: string | null;
  idempotencyKey: string | null;
};

export function createSaleEntity(
  manager: EntityManager,
  input: CreateSaleEntityInput,
): Sale {
  return manager.create(Sale, {
    saleID: input.saleID,
    tenantID: input.tenantID,
    store: { storeID: input.storeID },
    userID: input.userID,
    impersonatedBy: input.impersonatedBy ?? null,
    saleType: input.saleType,
    status: input.status,
    fmaPago: input.fmaPago,
    folio: input.folio,
    issueDate: input.issueDate,
    receiver: input.receiver,
    clientID: input.clientID ?? null,
    cashRegisterSessionID: input.cashRegisterSessionID ?? null,
    subtotal: input.subtotal,
    discount: input.discount,
    netTotal: input.netTotal,
    taxTotal: input.taxTotal,
    total: input.total,
    cogsTotal: input.cogsTotal,
    dteDocumentID: input.dteDocumentID ?? null,
    idempotencyKey: input.idempotencyKey,
  });
}

export function createSaleItems(
  manager: EntityManager,
  tenantID: string | undefined,
  saleID: string,
  items: PreparedSaleItem[],
): SaleItem[] {
  return items.map((item) =>
    manager.create(SaleItem, {
      tenantID,
      sale: { saleID },
      storeProductID: item.storeProductID,
      variationID: item.variationID,
      productName: item.productName,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      unitCost: item.unitCost,
      lineTotal: item.lineTotal,
    }),
  );
}
