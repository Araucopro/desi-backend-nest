import { DteDocument } from '../dte/entities/dte-document.entity';
import {
  FinancialMovement,
  FinancialMovementCategory,
  FinancialMovementDirection,
  FinancialMovementSourceType,
} from '../financial-movements/entities/financial-movement.entity';
import { Sale } from '../sales/entities/sale.entity';
import {
  IncomeStatementExpenseDetailDto,
  IncomeStatementMonthDto,
  IncomeStatementTotalsDto,
} from './dto/income-statement.dto';
import { SalesReportResponseDto } from './dto/sales-report.dto';
import {
  DiarioDto,
  DiarioMovimientoDto,
  DiarioResumenCategoriaDto,
} from './dto/diario.dto';
import {
  buildTotals,
  CountTotalAggregate,
  createExpenseDetailSeries,
  createMonthlySeries,
  expenseTypeForCategory,
  FinancialMovementRow,
  GroupedAggregate,
  isExpenseCategory,
  mergeGrouped,
  mergeSummary,
  serializeDocument,
  serializeSaleNote,
  toMoney,
  toNumber,
} from './report-helpers';
import {
  DEFAULT_TIMEZONE,
  getStartOfDayInTimezone,
  getStartOfMonthInTimezone,
} from '../common/utils/date-timezone.util';

export function buildIncomeStatementReport(
  rows: FinancialMovementRow[],
  year: number,
): {
  months: IncomeStatementMonthDto[];
  totals: IncomeStatementTotalsDto;
} {
  const salesIncomeByMonth = new Map<number, number>();
  const salesTaxByMonth = new Map<number, number>();
  const cogsByMonth = new Map<number, number>();
  const expensesByMonth = new Map<number, number>();
  const rejectedExpensesByMonth = new Map<number, number>();
  const purchasesByMonth = new Map<number, number>();
  const creditTaxByMonth = new Map<number, number>();
  const expenseDetailByMonth = new Map<
    number,
    IncomeStatementExpenseDetailDto[]
  >(
    createMonthlySeries(year).map((month) => [
      month.month,
      createExpenseDetailSeries(),
    ]),
  );

  for (const row of rows) {
    const monthNumber = Number(row.month);
    const amount = toNumber(row.total);
    const taxAmount = toNumber(row.taxTotal);
    const category = row.category;
    const add = (map: Map<number, number>, value: number) =>
      map.set(monthNumber, (map.get(monthNumber) ?? 0) + value);

    if (category === FinancialMovementCategory.VENTA) {
      add(salesIncomeByMonth, amount);
      add(salesTaxByMonth, taxAmount);
      continue;
    }

    if (category === FinancialMovementCategory.COSTO_VENTA) {
      add(cogsByMonth, amount);
      continue;
    }

    if (category === FinancialMovementCategory.COMPRA) {
      add(purchasesByMonth, amount);
      if (row.taxCredit) {
        add(creditTaxByMonth, taxAmount);
      }
      continue;
    }

    if (isExpenseCategory(category)) {
      const type = expenseTypeForCategory(category);
      const monthDetails =
        expenseDetailByMonth.get(monthNumber) ?? createExpenseDetailSeries();
      const typeDetail = monthDetails.find((item) => item.type === type);

      if (row.acceptedForTax) {
        add(expensesByMonth, amount);
        if (typeDetail) typeDetail.accepted += amount;
      } else {
        add(rejectedExpensesByMonth, amount);
        if (typeDetail) typeDetail.rejected += amount;
      }

      if (row.taxCredit) {
        add(creditTaxByMonth, taxAmount);
      }
    }
  }

  const months = createMonthlySeries(year).map((month) => {
    const salesIncome = salesIncomeByMonth.get(month.month) ?? 0;
    const salesTax = salesTaxByMonth.get(month.month) ?? 0;
    const cogs = cogsByMonth.get(month.month) ?? 0;
    const expenses = expensesByMonth.get(month.month) ?? 0;
    const rejectedExpenses = rejectedExpensesByMonth.get(month.month) ?? 0;
    const purchases = purchasesByMonth.get(month.month) ?? 0;
    const creditTax = creditTaxByMonth.get(month.month) ?? 0;
    const grossProfit = salesIncome - cogs;
    const net = salesIncome - cogs - expenses;

    return {
      ...month,
      salesIncome: toMoney(salesIncome),
      salesTax: toMoney(salesTax),
      cogs: toMoney(cogs),
      grossProfit: toMoney(grossProfit),
      expenses: toMoney(expenses),
      rejectedExpenses: toMoney(rejectedExpenses),
      purchases: toMoney(purchases),
      creditTax: toMoney(creditTax),
      expenseDetail:
        expenseDetailByMonth.get(month.month) ?? createExpenseDetailSeries(),
      net: toMoney(net),
    };
  });

  return {
    months,
    totals: buildTotals(months),
  };
}

export function buildPeriodBoundaries(
  now: Date,
  timeZone: string = DEFAULT_TIMEZONE,
) {
  const todayStart = getStartOfDayInTimezone(now, timeZone, 0);
  const tomorrowStart = getStartOfDayInTimezone(now, timeZone, 1);
  const yesterdayStart = getStartOfDayInTimezone(now, timeZone, -1);
  const monthStart = getStartOfMonthInTimezone(now, timeZone);

  return { todayStart, tomorrowStart, yesterdayStart, monthStart };
}

export function buildSalesReportResult(input: {
  paymentRaw: Array<Record<string, unknown>>;
  statusRaw: Array<Record<string, unknown>>;
  salePaymentRaw: Array<Record<string, unknown>>;
  saleStatusRaw: Array<Record<string, unknown>>;
  todaySummary: CountTotalAggregate;
  yesterdaySummary: CountTotalAggregate;
  monthSummary: CountTotalAggregate;
  todayNotes: CountTotalAggregate;
  yesterdayNotes: CountTotalAggregate;
  monthNotes: CountTotalAggregate;
  documents: DteDocument[];
  notes: Sale[];
  page: number;
  limit: number;
  total: number;
  notesTotal: number;
}): SalesReportResponseDto {
  const groupedByFmaPago: GroupedAggregate[] = mergeGrouped(
    input.paymentRaw,
    input.salePaymentRaw,
  );
  const groupedByStatus: GroupedAggregate[] = mergeGrouped(
    input.statusRaw,
    input.saleStatusRaw,
  );

  const combined = [
    ...input.documents.map((document) => serializeDocument(document)),
    ...input.notes.map((note) => serializeSaleNote(note)),
  ]
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    .slice((input.page - 1) * input.limit, input.page * input.limit);

  return {
    groupedByFmaPago,
    groupedByStatus,
    periodSummary: {
      today: mergeSummary(input.todaySummary, input.todayNotes),
      yesterday: mergeSummary(input.yesterdaySummary, input.yesterdayNotes),
      month: mergeSummary(input.monthSummary, input.monthNotes),
    },
    sales: combined,
    meta: {
      page: input.page,
      limit: input.limit,
      total: input.total + input.notesTotal,
    },
  };
}

export type DiarioExpenseInfo = {
  name: string;
  approved: boolean;
};

export function buildDiarioReport(input: {
  movements: FinancialMovement[];
  expenseById: Map<string, DiarioExpenseInfo>;
  dteFolioById: Map<string, number | null>;
  saleFolioById: Map<string, number | null>;
  mes: string;
  storeId?: string;
}): DiarioDto {
  const toISODate = (value: Date | string): string => {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  };

  const categoryOf = (category: FinancialMovementCategory) =>
    input.movements.filter((movement) => movement.category === category);

  const sumBy = (
    rows: FinancialMovement[],
    pick: (movement: FinancialMovement) => number,
  ) => rows.reduce((acc, movement) => acc + pick(movement), 0);

  const resumen: DiarioResumenCategoriaDto[] = (
    Object.values(FinancialMovementCategory) as FinancialMovementCategory[]
  ).map((categoria) => {
    const rows = categoryOf(categoria);
    return {
      categoria,
      cantidadMovimientos: rows.length,
      total: toMoney(sumBy(rows, (m) => toNumber(m.amount))),
      totalIva: toMoney(sumBy(rows, (m) => toNumber(m.taxAmount))),
      creditoFiscal: toMoney(
        sumBy(rows, (m) => (m.taxCredit ? toNumber(m.taxAmount) : 0)),
      ),
      aceptado: toMoney(
        sumBy(rows, (m) => (m.acceptedForTax ? toNumber(m.amount) : 0)),
      ),
      rechazado: toMoney(
        sumBy(rows, (m) => (!m.acceptedForTax ? toNumber(m.amount) : 0)),
      ),
    };
  });

  const ingresos = toMoney(
    sumBy(input.movements, (m) =>
      m.direction === FinancialMovementDirection.INGRESO
        ? toNumber(m.amount)
        : 0,
    ),
  );
  const egresos = toMoney(
    sumBy(input.movements, (m) =>
      m.direction === FinancialMovementDirection.EGRESO
        ? toNumber(m.amount)
        : 0,
    ),
  );

  const movimientos: DiarioMovimientoDto[] = input.movements.map((movement) => {
    const base = {
      id: movement.financialMovementID,
      fecha: toISODate(movement.date),
      direccion: movement.direction,
      categoria: movement.category,
      monto: toMoney(toNumber(movement.amount)),
      iva: toMoney(toNumber(movement.taxAmount)),
      creditoFiscal: movement.taxCredit,
      aceptadoParaImpuestos: movement.acceptedForTax,
      origen: movement.sourceType,
      origenId: movement.sourceID,
      origenDetalle: '',
    };

    switch (movement.sourceType) {
      case FinancialMovementSourceType.EXPENSE: {
        const expense = input.expenseById.get(movement.sourceID);
        return {
          ...base,
          origenDetalle: expense ? expense.name : 'Gasto (eliminado)',
          gastoId: movement.sourceID,
          gastoAprobado: expense?.approved,
        };
      }
      case FinancialMovementSourceType.DTE_DOCUMENT: {
        const folio = input.dteFolioById.get(movement.sourceID);
        return {
          ...base,
          origenDetalle:
            folio != null ? `DTE folio ${folio}` : 'DTE (sin folio)',
        };
      }
      case FinancialMovementSourceType.SALE_NOTE: {
        const folio = input.saleFolioById.get(movement.sourceID);
        return {
          ...base,
          origenDetalle:
            folio != null ? `Nota de venta folio ${folio}` : 'Nota de venta',
        };
      }
      case FinancialMovementSourceType.PURCHASE_ORDER:
        return { ...base, origenDetalle: 'Orden de compra' };
      case FinancialMovementSourceType.RETURN:
        return { ...base, origenDetalle: 'Devolución' };
      default:
        return { ...base, origenDetalle: movement.sourceType };
    }
  });

  const pendientesAprobacion = movimientos.filter(
    (movement) => movement.gastoAprobado === false,
  ).length;

  return {
    mes: input.mes,
    storeId: input.storeId,
    resumen,
    totales: {
      ingresos,
      egresos,
      neto: toMoney(ingresos - egresos),
      totalIva: toMoney(sumBy(input.movements, (m) => toNumber(m.taxAmount))),
      creditoFiscal: toMoney(
        sumBy(input.movements, (m) =>
          m.taxCredit ? toNumber(m.taxAmount) : 0,
        ),
      ),
    },
    pendientesAprobacion,
    movimientos,
  };
}
