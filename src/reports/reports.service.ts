import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  EntityTarget,
  In,
  IsNull,
  ObjectLiteral,
  Repository,
} from 'typeorm';
import { DteDocument } from '../dte/entities/dte-document.entity';
import { Expense } from '../expenses/entities/expense.entity';
import {
  FinancialMovement,
  FinancialMovementCategory,
  FinancialMovementSourceType,
} from '../financial-movements/entities/financial-movement.entity';
import { CashMovement } from '../cash-registers/entities/cash-movement.entity';
import { CashRegister } from '../cash-registers/entities/cash-register.entity';
import { CashRegisterSession } from '../cash-registers/entities/cash-register-session.entity';
import { StoreProduct } from '../relations/storeproduct/entities/storeproduct.entity';
import { Store } from '../stores/entities/store.entity';
import { resolveStorePricingTaxConfig } from '../stores/store-pricing-tax-config';
import { IncomeStatementQueryDto } from './dto/income-statement-query.dto';
import { IncomeStatementDto } from './dto/income-statement.dto';
import { ReportsSaleFilterDto } from './dto/report-salesFilter.dto';
import { SalesReportResponseDto } from './dto/sales-report.dto';
import { DiarioQueryDto } from './dto/diario-query.dto';
import { DiarioDto } from './dto/diario.dto';
import { PreBalanceQueryDto } from './dto/pre-balance-query.dto';
import { PreBalanceDto } from './dto/pre-balance.dto';
import {
  FixedAssetDto,
  FixedAssetQueryDto,
  CreateFixedAssetDto,
  UpdateFixedAssetDto,
  PreBalanceDatosDto,
  UpsertPreBalanceDatosDto,
} from './dto/pre-balance-datos.dto';
import { PreBalanceData } from './entities/pre-balance-data.entity';
import { FixedAsset } from './entities/fixed-asset.entity';
import { TenantContextService } from '../multitenant/tenant-context.service';
import { Sale } from '../sales/entities/sale.entity';
import { TransactionRunnerService } from '../common/services/transaction-runner.service';
import { TenantAbility } from '../auth/ability/ability.factory';
import {
  JwtPayload,
  MasterJwtPayload,
} from '../auth/interfaces/jwt-payload.interface';
import {
  accountingStoreIDs,
  accountingTenantID,
} from '../common/helpers/accounting-access.helper';
import {
  getMonthBounds,
  getYearBounds,
  normalizeDates,
  parseMes,
  toNumber,
} from './report-helpers';
import {
  aggregateDteCountAndTotal,
  aggregateInventoryValue,
  aggregateMovements,
  aggregateSaleNoteCountAndTotal,
  aggregateYearMovements,
  fetchCajaTotal,
  fetchDocumentList,
  fetchDtePaymentBreakdown,
  fetchDteStatusBreakdown,
  fetchMonthlyMovements,
  fetchSaleNoteList,
  fetchSalePaymentBreakdown,
  fetchSaleStatusBreakdown,
} from './reports-repository.helpers';
import {
  buildDiarioReport,
  buildIncomeStatementReport,
  buildPeriodBoundaries,
  buildPreBalanceReport,
  buildSalesReportResult,
  toFixedAssetDto,
} from './reports-engine';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(DteDocument)
    private readonly dteDocumentRepository: Repository<DteDocument>,
    @InjectRepository(FinancialMovement)
    private readonly financialMovementRepository: Repository<FinancialMovement>,
    @InjectRepository(Sale)
    private readonly saleRepository: Repository<Sale>,
    @Optional()
    @InjectRepository(Expense)
    private readonly expenseRepository?: Repository<Expense>,
    @Optional() private readonly tenantContext?: TenantContextService,
    @Optional() private readonly transactionRunner?: TransactionRunnerService,
    // Repositorios del Pre-Balance (opcionales como Expense: los tests
    // existentes construyen el servicio solo con los 3 primeros).
    @Optional()
    @InjectRepository(PreBalanceData)
    private readonly preBalanceDataRepository?: Repository<PreBalanceData>,
    @Optional()
    @InjectRepository(FixedAsset)
    private readonly fixedAssetRepository?: Repository<FixedAsset>,
    @Optional()
    @InjectRepository(Store)
    private readonly storeRepository?: Repository<Store>,
    @Optional()
    @InjectRepository(StoreProduct)
    private readonly storeProductRepository?: Repository<StoreProduct>,
    @Optional()
    @InjectRepository(CashRegisterSession)
    private readonly cashRegisterSessionRepository?: Repository<CashRegisterSession>,
    @Optional()
    @InjectRepository(CashRegister)
    private readonly cashRegisterRepository?: Repository<CashRegister>,
    @Optional()
    @InjectRepository(CashMovement)
    private readonly cashMovementRepository?: Repository<CashMovement>,
  ) {}

  private runInTransaction<T>(
    callback: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (this.transactionRunner) {
      return this.transactionRunner.run(callback, (cb) =>
        cb(this.buildFallbackManager()),
      );
    }

    if (this.tenantContext) {
      return this.tenantContext.transaction(callback);
    }

    return callback(this.buildFallbackManager());
  }

  private buildFallbackManager(): EntityManager {
    const manager = {
      getRepository: <T extends ObjectLiteral>(target: EntityTarget<T>) => {
        if (target === FinancialMovement) {
          return this.financialMovementRepository;
        }
        if (target === DteDocument) {
          return this.dteDocumentRepository;
        }
        if (target === Sale) {
          return this.saleRepository;
        }
        if (target === Expense) {
          if (!this.expenseRepository) {
            throw new Error(
              'Repositorio de gastos no disponible fuera de contexto tenant',
            );
          }
          return this.expenseRepository;
        }
        if (target === PreBalanceData) {
          if (!this.preBalanceDataRepository) {
            throw new Error(
              'Repositorio de datos del pre-balance no disponible fuera de contexto tenant',
            );
          }
          return this.preBalanceDataRepository;
        }
        if (target === FixedAsset) {
          if (!this.fixedAssetRepository) {
            throw new Error(
              'Repositorio de activos fijos no disponible fuera de contexto tenant',
            );
          }
          return this.fixedAssetRepository;
        }
        if (target === Store) {
          if (!this.storeRepository) {
            throw new Error(
              'Repositorio de tiendas no disponible fuera de contexto tenant',
            );
          }
          return this.storeRepository;
        }
        if (target === StoreProduct) {
          if (!this.storeProductRepository) {
            throw new Error(
              'Repositorio de productos de tienda no disponible fuera de contexto tenant',
            );
          }
          return this.storeProductRepository;
        }
        if (target === CashRegisterSession) {
          if (!this.cashRegisterSessionRepository) {
            throw new Error(
              'Repositorio de sesiones de caja no disponible fuera de contexto tenant',
            );
          }
          return this.cashRegisterSessionRepository;
        }
        if (target === CashRegister) {
          if (!this.cashRegisterRepository) {
            throw new Error(
              'Repositorio de cajas no disponible fuera de contexto tenant',
            );
          }
          return this.cashRegisterRepository;
        }
        if (target === CashMovement) {
          if (!this.cashMovementRepository) {
            throw new Error(
              'Repositorio de movimientos de caja no disponible fuera de contexto tenant',
            );
          }
          return this.cashMovementRepository;
        }
        throw new Error('Repositorio no disponible fuera de contexto tenant');
      },
    } as unknown as EntityManager;
    return manager;
  }

  async getIncomeStatement(
    filter: IncomeStatementQueryDto,
  ): Promise<IncomeStatementDto> {
    return this.runInTransaction(async (manager) => {
      const timeZone = this.tenantContext?.getTimeZone() ?? 'America/Santiago';
      const year = filter.year ?? new Date().getFullYear();
      const { start, end } = getYearBounds(year, timeZone);

      const movementRepo = manager.getRepository(FinancialMovement);
      const rows = await aggregateMovements(
        movementRepo,
        start,
        end,
        filter.storeId,
      );

      const { months, totals } = buildIncomeStatementReport(rows, year);

      return {
        year,
        storeId: filter.storeId,
        months,
        totals,
      };
    });
  }

  async getDiario(
    filter: DiarioQueryDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<DiarioDto> {
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      const storeIDs = await accountingStoreIDs(
        manager,
        tenantID,
        user,
        ability,
        filter.storeId,
      );
      const timeZone = this.tenantContext?.getTimeZone() ?? 'America/Santiago';
      const { year, month } = parseMes(filter.mes);
      const { start, end } = getMonthBounds(year, month, timeZone);

      const movementRepo = manager.getRepository(FinancialMovement);
      const movements = await fetchMonthlyMovements(
        movementRepo,
        tenantID,
        start,
        end,
        storeIDs,
        filter.categoria,
      );

      const uniqueIds = (sourceType: FinancialMovementSourceType) => [
        ...new Set(
          movements
            .filter((movement) => movement.sourceType === sourceType)
            .map((movement) => movement.sourceID),
        ),
      ];

      const expenseIds = uniqueIds(FinancialMovementSourceType.EXPENSE);
      const expenses =
        expenseIds.length > 0
          ? await manager.getRepository(Expense).find({
              where: { tenantID, id: In(expenseIds) },
            })
          : [];
      const expenseById = new Map(
        expenses.map((expense) => [
          expense.id,
          { name: expense.name, approved: expense.approved },
        ]),
      );

      const dteIds = uniqueIds(FinancialMovementSourceType.DTE_DOCUMENT);
      const documents =
        dteIds.length > 0
          ? await manager.getRepository(DteDocument).find({
              where: { tenantID, dteDocumentID: In(dteIds) },
            })
          : [];
      const dteFolioById = new Map(
        documents.map((document) => [
          document.dteDocumentID,
          document.folio ?? null,
        ]),
      );

      const saleIds = uniqueIds(FinancialMovementSourceType.SALE_NOTE);
      const sales =
        saleIds.length > 0
          ? await manager.getRepository(Sale).find({
              where: { tenantID, saleID: In(saleIds) },
            })
          : [];
      const saleFolioById = new Map(
        sales.map((sale) => [sale.saleID, sale.folio ?? null]),
      );

      return buildDiarioReport({
        movements,
        expenseById,
        dteFolioById,
        saleFolioById,
        mes: filter.mes,
        storeId: filter.storeId,
      });
    });
  }

  async getSalesReport(
    filter: ReportsSaleFilterDto,
  ): Promise<SalesReportResponseDto> {
    return this.runInTransaction(async (manager) => {
      const timeZone = this.tenantContext?.getTimeZone() ?? 'America/Santiago';
      const dteRepo = manager.getRepository(DteDocument);
      const saleRepo = manager.getRepository(Sale);
      const { storeId, page = 1, limit = 50 } = filter;
      const { from, to } = normalizeDates(filter.from, filter.to, timeZone);

      const paymentRaw = await fetchDtePaymentBreakdown(
        dteRepo,
        from,
        to,
        storeId,
      );
      const statusRaw = await fetchDteStatusBreakdown(
        dteRepo,
        from,
        to,
        storeId,
      );
      const salePaymentRaw = await fetchSalePaymentBreakdown(
        saleRepo,
        from,
        to,
        storeId,
      );
      const saleStatusRaw = await fetchSaleStatusBreakdown(
        saleRepo,
        from,
        to,
        storeId,
      );

      const { todayStart, tomorrowStart, yesterdayStart, monthStart } =
        buildPeriodBoundaries(new Date(), timeZone);

      const todaySummary = await aggregateDteCountAndTotal(
        dteRepo,
        todayStart.toISOString(),
        tomorrowStart.toISOString(),
        storeId,
      );
      const yesterdaySummary = await aggregateDteCountAndTotal(
        dteRepo,
        yesterdayStart.toISOString(),
        todayStart.toISOString(),
        storeId,
      );
      const monthSummary = await aggregateDteCountAndTotal(
        dteRepo,
        monthStart.toISOString(),
        tomorrowStart.toISOString(),
        storeId,
      );
      const todayNotes = await aggregateSaleNoteCountAndTotal(
        saleRepo,
        todayStart.toISOString(),
        tomorrowStart.toISOString(),
        storeId,
      );
      const yesterdayNotes = await aggregateSaleNoteCountAndTotal(
        saleRepo,
        yesterdayStart.toISOString(),
        todayStart.toISOString(),
        storeId,
      );
      const monthNotes = await aggregateSaleNoteCountAndTotal(
        saleRepo,
        monthStart.toISOString(),
        tomorrowStart.toISOString(),
        storeId,
      );

      const [documents, total] = await fetchDocumentList(
        dteRepo,
        from,
        to,
        storeId,
        page * limit,
      );
      const [notes, notesTotal] = await fetchSaleNoteList(
        saleRepo,
        from,
        to,
        storeId,
        page * limit,
      );

      return buildSalesReportResult({
        paymentRaw,
        statusRaw,
        salePaymentRaw,
        saleStatusRaw,
        todaySummary,
        yesterdaySummary,
        monthSummary,
        todayNotes,
        yesterdayNotes,
        monthNotes,
        documents,
        notes,
        page,
        limit,
        total,
        notesTotal,
      });
    });
  }

  private toDatosDto(
    row: PreBalanceData,
    guardado: boolean,
  ): PreBalanceDatosDto {
    return {
      anio: row.anio,
      storeId: row.storeID,
      capitalSocial: toNumber(row.capitalSocial),
      remanenteIvaAnterior: toNumber(row.remanenteIvaAnterior),
      utilidadesAcumuladas: toNumber(row.utilidadesAcumuladas),
      clientes: toNumber(row.clientes),
      proveedores: toNumber(row.proveedores),
      honorariosAdicionales: toNumber(row.honorariosAdicionales),
      reservas: toNumber(row.reservas),
      guardado,
    };
  }

  /**
   * Datos del período efectivos: la fila de la tienda pedida, si existe;
   * si no, la fila del tenant solo para usuarios con alcance global;
   * si tampoco existe una fila accesible, los
   * valores por defecto de la maqueta con guardado: false.
   */
  private async resolveDatosPreBalance(
    manager: EntityManager,
    tenantID: string,
    anio: number,
    storeId: string | undefined,
    allowTenantFallback: boolean,
  ): Promise<PreBalanceDatosDto> {
    const repo = manager.getRepository(PreBalanceData);
    let row: PreBalanceData | null = null;
    if (storeId) {
      row = await repo.findOne({
        where: { tenantID, anio, storeID: storeId },
      });
    }
    if (!row && allowTenantFallback) {
      row = await repo.findOne({
        where: { tenantID, anio, storeID: IsNull() },
      });
    }
    if (!row) {
      return {
        anio,
        storeId: storeId ?? null,
        capitalSocial: 12000000,
        remanenteIvaAnterior: 0,
        utilidadesAcumuladas: 0,
        clientes: 0,
        proveedores: 0,
        honorariosAdicionales: 0,
        reservas: 0,
        guardado: false,
      };
    }
    return this.toDatosDto(row, true);
  }

  async getPreBalance(
    filter: PreBalanceQueryDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<PreBalanceDto> {
    if (!filter.storeId && !ability.can('stores:bypass-scope')) {
      throw new ForbiddenException('Debes indicar una tienda autorizada');
    }
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      const storeIDs = await accountingStoreIDs(
        manager,
        tenantID,
        user,
        ability,
        filter.storeId,
      );
      const timeZone = this.tenantContext?.getTimeZone() ?? 'America/Santiago';
      const { start, end } = getYearBounds(filter.anio, timeZone);

      const movementRepo = manager.getRepository(FinancialMovement);
      const rows = await aggregateYearMovements(
        movementRepo,
        tenantID,
        start,
        end,
        storeIDs,
      );
      const { months, totals } = buildIncomeStatementReport(rows, filter.anio);

      const inventoryRows = await aggregateInventoryValue(
        manager.getRepository(StoreProduct),
        tenantID,
        storeIDs,
      );
      const inventario = inventoryRows.reduce(
        (acc, row) => acc + toNumber(row.total),
        0,
      );

      const caja = await fetchCajaTotal(manager, tenantID, storeIDs);

      const datos = await this.resolveDatosPreBalance(
        manager,
        tenantID,
        filter.anio,
        filter.storeId,
        ability.can('stores:bypass-scope'),
      );

      const assetRepo = manager.getRepository(FixedAsset);
      let assets: FixedAsset[] = [];
      if (!storeIDs || storeIDs.length > 0) {
        assets = await assetRepo.find({
          where: storeIDs ? { tenantID, storeID: In(storeIDs) } : { tenantID },
          order: { descripcion: 'ASC' },
        });
      }

      // PPM por tienda: ventas brutas del año por tienda × su tasa guardada
      // en configuración (Store.ppmRate); sin tasa guardada, el default 1,0%.
      const ventasPorTienda = new Map<string, number>();
      for (const row of rows) {
        if (row.category === FinancialMovementCategory.VENTA) {
          const storeID = row.storeID ?? '';
          ventasPorTienda.set(
            storeID,
            (ventasPorTienda.get(storeID) ?? 0) + toNumber(row.total),
          );
        }
      }
      const stores = await manager
        .getRepository(Store)
        .find({ where: { tenantID } });
      const storesInScope = storeIDs
        ? stores.filter((store) => storeIDs.includes(store.storeID))
        : stores;
      const ppmPorTienda = storesInScope.map((store) => ({
        storeId: store.storeID,
        ppmPorcentaje: resolveStorePricingTaxConfig(store, filter.anio).ppmRate,
        ventasBrutas: ventasPorTienda.get(store.storeID) ?? 0,
      }));

      // Primera Categoría por tienda: tasa efectiva de configuración
      // (override guardado manda; si no, sugerida por régimen/calendario)
      // sobre la utilidad neta de cada tienda.
      const primeraCategoriaPorTienda = storesInScope.map((store) => ({
        storeId: store.storeID,
        tasa: resolveStorePricingTaxConfig(store, filter.anio)
          .primeraCategoriaRate,
        base: buildIncomeStatementReport(
          rows.filter((row) => row.storeID === store.storeID),
          filter.anio,
        ).totals.net,
      }));

      return buildPreBalanceReport({
        anio: filter.anio,
        storeId: filter.storeId,
        incomeStatement: { months, totals },
        inventario,
        caja,
        datos,
        activosFijos: assets,
        ppmPorTienda,
        primeraCategoriaPorTienda,
      });
    });
  }

  async getDatosPreBalance(
    filter: PreBalanceQueryDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<PreBalanceDatosDto> {
    if (!filter.storeId && !ability.can('stores:bypass-scope')) {
      throw new ForbiddenException('Debes indicar una tienda autorizada');
    }
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      await accountingStoreIDs(
        manager,
        tenantID,
        user,
        ability,
        filter.storeId,
      );
      return this.resolveDatosPreBalance(
        manager,
        tenantID,
        filter.anio,
        filter.storeId,
        ability.can('stores:bypass-scope'),
      );
    });
  }

  async upsertDatosPreBalance(
    dto: UpsertPreBalanceDatosDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<PreBalanceDatosDto> {
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      if (dto.storeId) {
        await accountingStoreIDs(manager, tenantID, user, ability, dto.storeId);
      } else if (!ability.can('stores:bypass-scope')) {
        throw new ForbiddenException(
          'Solo un administrador puede guardar datos del período sin tienda',
        );
      }

      const repo = manager.getRepository(PreBalanceData);
      let row = await repo.findOne({
        where: dto.storeId
          ? { tenantID, anio: dto.anio, storeID: dto.storeId }
          : { tenantID, anio: dto.anio, storeID: IsNull() },
      });
      if (!row) {
        row = repo.create({
          tenantID,
          anio: dto.anio,
          storeID: dto.storeId ?? null,
          capitalSocial: 12000000,
          remanenteIvaAnterior: 0,
          utilidadesAcumuladas: 0,
          clientes: 0,
          proveedores: 0,
          honorariosAdicionales: 0,
          reservas: 0,
        });
      }
      const campos = [
        'capitalSocial',
        'remanenteIvaAnterior',
        'utilidadesAcumuladas',
        'clientes',
        'proveedores',
        'honorariosAdicionales',
        'reservas',
      ] as const;
      for (const campo of campos) {
        if (dto[campo] !== undefined) {
          row[campo] = dto[campo];
        }
      }
      const saved = await repo.save(row);
      return this.toDatosDto(saved, true);
    });
  }

  async listActivosFijos(
    filter: FixedAssetQueryDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<FixedAssetDto[]> {
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      const storeIDs = await accountingStoreIDs(
        manager,
        tenantID,
        user,
        ability,
        filter.storeId,
      );
      if (storeIDs && storeIDs.length === 0) {
        return [];
      }
      const assets = await manager.getRepository(FixedAsset).find({
        where: storeIDs ? { tenantID, storeID: In(storeIDs) } : { tenantID },
        order: { descripcion: 'ASC' },
      });
      return assets.map(toFixedAssetDto);
    });
  }

  async createActivoFijo(
    dto: CreateFixedAssetDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<FixedAssetDto> {
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      await accountingStoreIDs(manager, tenantID, user, ability, dto.storeId);
      const asset = await manager.getRepository(FixedAsset).save(
        manager.getRepository(FixedAsset).create({
          tenantID,
          storeID: dto.storeId,
          descripcion: dto.descripcion,
          valorOriginal: dto.valorOriginal,
          depAnual: dto.depAnual,
          vidaUtilMeses: dto.vidaUtilMeses ?? null,
        }),
      );
      return toFixedAssetDto(asset);
    });
  }

  async updateActivoFijo(
    id: string,
    dto: UpdateFixedAssetDto,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<FixedAssetDto> {
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      const repo = manager.getRepository(FixedAsset);
      const asset = await repo.findOne({ where: { tenantID, id } });
      if (!asset) {
        throw new NotFoundException('Activo fijo no encontrado');
      }
      await accountingStoreIDs(manager, tenantID, user, ability, asset.storeID);
      if (dto.descripcion !== undefined) {
        asset.descripcion = dto.descripcion;
      }
      if (dto.valorOriginal !== undefined) {
        asset.valorOriginal = dto.valorOriginal;
      }
      if (dto.depAnual !== undefined) {
        asset.depAnual = dto.depAnual;
      }
      if (dto.vidaUtilMeses !== undefined) {
        asset.vidaUtilMeses = dto.vidaUtilMeses ?? null;
      }
      const saved = await repo.save(asset);
      return toFixedAssetDto(saved);
    });
  }

  async deleteActivoFijo(
    id: string,
    user: JwtPayload | MasterJwtPayload,
    ability: TenantAbility,
  ): Promise<{ eliminado: boolean }> {
    const tenantID = accountingTenantID(user, this.tenantContext);
    return this.runInTransaction(async (manager) => {
      const repo = manager.getRepository(FixedAsset);
      const asset = await repo.findOne({ where: { tenantID, id } });
      if (!asset) {
        throw new NotFoundException('Activo fijo no encontrado');
      }
      await accountingStoreIDs(manager, tenantID, user, ability, asset.storeID);
      await repo.remove(asset);
      return { eliminado: true };
    });
  }
}
