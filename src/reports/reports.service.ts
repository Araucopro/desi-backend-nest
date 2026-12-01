import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  EntityTarget,
  In,
  ObjectLiteral,
  Repository,
} from 'typeorm';
import { DteDocument } from '../dte/entities/dte-document.entity';
import { Expense } from '../expenses/entities/expense.entity';
import {
  FinancialMovement,
  FinancialMovementSourceType,
} from '../financial-movements/entities/financial-movement.entity';
import { IncomeStatementQueryDto } from './dto/income-statement-query.dto';
import { IncomeStatementDto } from './dto/income-statement.dto';
import { ReportsSaleFilterDto } from './dto/report-salesFilter.dto';
import { SalesReportResponseDto } from './dto/sales-report.dto';
import { DiarioQueryDto } from './dto/diario-query.dto';
import { DiarioDto } from './dto/diario.dto';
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
} from './report-helpers';
import {
  aggregateDteCountAndTotal,
  aggregateMovements,
  aggregateSaleNoteCountAndTotal,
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
  buildSalesReportResult,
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
}
