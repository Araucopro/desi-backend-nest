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
import { PreBalanceDatosDto, FixedAssetDto } from './dto/pre-balance-datos.dto';
import {
  PreBalanceDto,
  PreBalancePpmTiendaDto,
  PreBalancePrimeraCategoriaTiendaDto,
} from './dto/pre-balance.dto';
import { roundClpCash, TAX_RATE } from '../common/utils/money.util';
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
  tasaPrimeraCategoria,
  toMoney,
  toNumber,
} from './report-helpers';
import { ExpenseType } from '../expenses/entities/expense.entity';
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

export type PreBalanceEngineActivoFijo = {
  id: string;
  storeID: string;
  descripcion: string;
  valorOriginal: number;
  depAnual: number;
  vidaUtilMeses?: number | null;
};

export type PreBalanceEnginePpmTienda = {
  storeId: string;
  /** Tasa PPM guardada de la tienda (o DEFAULT_PPM_RATE si no hay una). */
  ppmPorcentaje: number;
  /** Ventas brutas del año de la tienda (neto, sin IVA). */
  ventasBrutas: number;
};

export type PreBalanceEnginePrimeraCategoriaTienda = {
  storeId: string;
  /**
   * Tasa de Primera Categoría efectiva de la tienda (override guardado o
   * sugerida por régimen/calendario; ver store-pricing-tax-config.ts).
   */
  tasa: number;
  /** Utilidad neta del año de la tienda (puede ser negativa). */
  base: number;
};

/** Depreciación lineal con regla de caja (CLP enteros). */
export function toFixedAssetDto(
  asset: PreBalanceEngineActivoFijo,
): FixedAssetDto {
  const valorOriginal = roundClpCash(toNumber(asset.valorOriginal));
  const depAnio = roundClpCash(
    (valorOriginal * toNumber(asset.depAnual)) / 100,
  );
  return {
    id: asset.id,
    storeId: asset.storeID,
    descripcion: asset.descripcion,
    valorOriginal,
    depAnual: toNumber(asset.depAnual),
    depAnio,
    valorLibro: Math.max(0, valorOriginal - depAnio),
    vidaUtilMeses: asset.vidaUtilMeses ?? null,
  };
}

/**
 * Pre-Balance anual (maqueta view-prebalance, verificado contra
 * index.html/app.js 2026-12-03). Todos los montos salen en CLP enteros
 * (regla de caja roundClpCash, sin centavos).
 *
 * Tab 1 "Pre-Balance de Gestión" (2 columnas): el Capital Social se
 * deriva (Activos − Pasivos − Utilidades), como en la maqueta, así que
 * el Tab 1 siempre cuadra. Tab 2 "Balance de Trabajo Estimado"
 * (5 columnas): las filas PÉRDIDA usan los 3 tipos de gasto que existen
 * en el back (operacionales, administrativos, financieros) + Honorarios
 * manual; el detalle de 11 filas de la maqueta requiere un subtipo de
 * gasto que aún no existe en el back.
 *
 * PPM: tasa guardada por tienda (Store.ppmRate, editable en
 * Configuración); si la tienda no tiene una guardada, DEFAULT_PPM_RATE.
 * Las tasas 3% (Estado de Resultados) y 0,25% (Balance) de la maqueta
 * son sobras y NO se usan (decisión de Miguel 2026-12-03).
 *
 * Primera Categoría: tasa efectiva por tienda desde Configuración
 * (override guardado manda; si no, sugerida por régimen/calendario).
 * Sin detalle por tienda se cae al calendario Pro Pyme sobre la utilidad
 * total, como antes de existir la configuración.
 */
export function buildPreBalanceReport(input: {
  anio: number;
  storeId?: string;
  incomeStatement: {
    months: IncomeStatementMonthDto[];
    totals: IncomeStatementTotalsDto;
  };
  inventario: number;
  caja: number;
  datos: PreBalanceDatosDto;
  activosFijos: PreBalanceEngineActivoFijo[];
  ppmPorTienda: PreBalanceEnginePpmTienda[];
  primeraCategoriaPorTienda?: PreBalanceEnginePrimeraCategoriaTienda[];
}): PreBalanceDto {
  const { totals, months } = input.incomeStatement;
  const datos = input.datos;
  const round = roundClpCash;

  const ventasBrutas = round(toNumber(totals.salesIncome));
  const cmv = round(toNumber(totals.cogs));
  const gastosRechazados = round(toNumber(totals.rejectedExpenses));

  const gastoPorTipo = new Map<ExpenseType, number>();
  for (const month of months) {
    for (const detail of month.expenseDetail ?? []) {
      gastoPorTipo.set(
        detail.type,
        (gastoPorTipo.get(detail.type) ?? 0) + toNumber(detail.accepted),
      );
    }
  }
  const gastosOperacionales = round(
    gastoPorTipo.get(ExpenseType.OPERATIONAL) ?? 0,
  );
  const gastosAdministrativos = round(
    gastoPorTipo.get(ExpenseType.ADMINISTRATIVE) ?? 0,
  );
  const gastosFinancieros = round(gastoPorTipo.get(ExpenseType.FINANCIAL) ?? 0);
  const honorarios = round(toNumber(datos.honorariosAdicionales));

  const perdidaRows = [
    { concepto: 'Costo de ventas (CMV)', monto: cmv },
    { concepto: 'Gastos operacionales', monto: gastosOperacionales },
    { concepto: 'Gastos administrativos', monto: gastosAdministrativos },
    { concepto: 'Gastos financieros', monto: gastosFinancieros },
    { concepto: 'Honorarios', monto: honorarios },
  ].filter((row) => row.monto !== 0);
  const totalPerdida = perdidaRows.reduce((acc, row) => acc + row.monto, 0);
  const totalGanancia = ventasBrutas;
  const utilidadEjercicio = totalGanancia - totalPerdida;

  const ppmPorTienda: PreBalancePpmTiendaDto[] = input.ppmPorTienda.map(
    (item) => ({
      storeId: item.storeId,
      ppmPorcentaje: item.ppmPorcentaje,
      ventasBrutas: round(toNumber(item.ventasBrutas)),
      ppmEstimado: round(
        (toNumber(item.ventasBrutas) * item.ppmPorcentaje) / 100,
      ),
    }),
  );
  const ppmEstimado = ppmPorTienda.reduce(
    (acc, item) => acc + item.ppmEstimado,
    0,
  );
  const tasasPpm = [...new Set(ppmPorTienda.map((item) => item.ppmPorcentaje))];
  const ppmPorcentaje = tasasPpm.length === 1 ? tasasPpm[0] : null;

  const primeraPorTienda: PreBalancePrimeraCategoriaTiendaDto[] = (
    input.primeraCategoriaPorTienda ?? []
  ).map((item) => {
    const base = Math.max(0, round(toNumber(item.base)));
    return {
      storeId: item.storeId,
      tasa: item.tasa,
      base,
      provision: round((base * item.tasa) / 100),
    };
  });
  const basePrimera =
    primeraPorTienda.length > 0
      ? primeraPorTienda.reduce((acc, item) => acc + item.base, 0)
      : Math.max(0, round(toNumber(totals.net)));
  const provisionPrimera =
    primeraPorTienda.length > 0
      ? primeraPorTienda.reduce((acc, item) => acc + item.provision, 0)
      : round((basePrimera * tasaPrimeraCategoria(input.anio)) / 100);
  const tasasPrimera = [...new Set(primeraPorTienda.map((item) => item.tasa))];
  const tasaPrimera: number | null =
    primeraPorTienda.length === 0
      ? tasaPrimeraCategoria(input.anio)
      : tasasPrimera.length === 1
        ? tasasPrimera[0]
        : null;

  const remanenteIva = round(
    Math.max(
      0,
      toNumber(datos.remanenteIvaAnterior) +
        toNumber(totals.creditTax) -
        toNumber(totals.salesTax),
    ),
  );

  const inventario = round(toNumber(input.inventario));
  const caja = round(toNumber(input.caja));
  const clientes = round(toNumber(datos.clientes));
  const proveedores = round(toNumber(datos.proveedores));
  const capitalSocialManual = round(toNumber(datos.capitalSocial));
  const utilidadesAcumuladas = round(toNumber(datos.utilidadesAcumuladas));
  const reservas = round(toNumber(datos.reservas));

  const activosFijos: FixedAssetDto[] = input.activosFijos.map(toFixedAssetDto);
  const totalActivosFijos = activosFijos.reduce(
    (acc, asset) => acc + asset.valorLibro,
    0,
  );

  // Tab 1 — Pre-Balance de Gestión (2 columnas).
  const totalActivos = inventario + totalActivosFijos;
  const totalPasivos = proveedores;
  const utilidadesRetenidas = round(
    toNumber(datos.utilidadesAcumuladas) + utilidadEjercicio,
  );
  const capitalSocialDerivado =
    totalActivos - totalPasivos - utilidadesRetenidas - reservas;
  const totalPatrimonio =
    utilidadesRetenidas + reservas + capitalSocialDerivado;
  const descuadreTab1 = totalActivos - (totalPasivos + totalPatrimonio);

  // Tab 2 — Balance de Trabajo Estimado (5 columnas).
  const activoRows = [
    { concepto: 'Caja', monto: caja },
    { concepto: 'Clientes', monto: clientes },
    { concepto: 'Mercadería', monto: inventario },
    { concepto: 'PPM estimado', monto: ppmEstimado },
    { concepto: 'Remanente crédito fiscal IVA', monto: remanenteIva },
    ...activosFijos.map((asset) => ({
      concepto: asset.descripcion,
      monto: asset.valorLibro,
    })),
  ];
  const pasivoRows = [
    { concepto: 'Proveedores', monto: proveedores },
    { concepto: 'Créditos bancarios', monto: 0 },
    { concepto: 'Obligaciones previsionales', monto: 0 },
    { concepto: 'Capital Social', monto: capitalSocialManual },
    { concepto: 'Utilidades acumuladas', monto: utilidadesAcumuladas },
  ];
  const totalActivo = activoRows.reduce((acc, row) => acc + row.monto, 0);
  const totalPasivo = pasivoRows.reduce((acc, row) => acc + row.monto, 0);
  const descuadreTab2 = totalActivo - totalPasivo;

  return {
    anio: input.anio,
    storeId: input.storeId,
    datos,
    activosFijos,
    tab1: {
      activos: {
        inventario,
        otros: 0,
        totalCorriente: inventario,
        activosFijos: totalActivosFijos,
        totalNoCorriente: totalActivosFijos,
        intangibles: 0,
        total: totalActivos,
      },
      pasivos: {
        cuentasPorPagar: proveedores,
        creditosCortoPlazo: 0,
        totalCorriente: proveedores,
        creditosLargoPlazo: 0,
        totalNoCorriente: 0,
        total: totalPasivos,
      },
      patrimonio: {
        utilidadesRetenidas,
        reservas,
        capitalSocial: capitalSocialDerivado,
        total: totalPatrimonio,
      },
      descuadre: descuadreTab1,
      cuadrado: Math.abs(descuadreTab1) < 100,
    },
    tab2: {
      activo: activoRows,
      pasivo: pasivoRows,
      perdida: perdidaRows,
      ganancia: [{ concepto: 'Ventas (brutas)', monto: ventasBrutas }],
      totales: {
        activo: totalActivo,
        pasivo: totalPasivo,
        perdida: totalPerdida,
        ganancia: totalGanancia,
        utilidadEjercicio,
        gastosRechazados,
      },
      sumasIguales: {
        izquierda: totalActivo + totalPerdida,
        derecha: totalPasivo + totalGanancia,
      },
      descuadre: descuadreTab2,
      cuadrado: Math.abs(descuadreTab2) < 500,
    },
    fiscal: {
      ppmPorcentaje,
      ppmPorTienda,
      ppmEstimado,
      primeraCategoria: {
        tasa: tasaPrimera,
        base: basePrimera,
        provision: provisionPrimera,
        porTienda: primeraPorTienda,
      },
      ivaPorcentaje: TAX_RATE * 100,
    },
    advertencias: [
      'Los créditos bancarios están en $0: aún no existe la entidad de créditos en el back (llegará con Datos Bancarios).',
      'Las obligaciones previsionales están en $0: la maqueta no tiene campo de entrada para este dato.',
      'Las filas de pérdida usan los 3 tipos de gasto del back (operacionales, administrativos, financieros); el detalle de 11 filas de la maqueta requiere un subtipo de gasto que aún no existe.',
      'Los intangibles están en $0: no se guardan en esta versión.',
    ],
  };
}
