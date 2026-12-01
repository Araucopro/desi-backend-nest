import { DteDocumentStatus } from '../dte/entities/dte-document.entity';
import {
  FinancialMovement,
  FinancialMovementCategory,
  FinancialMovementDirection,
  FinancialMovementSourceType,
} from '../financial-movements/entities/financial-movement.entity';
import { ExpenseType } from '../expenses/entities/expense.entity';
import { SaleStatus, SaleType } from '../sales/entities/sale.entity';
import { FinancialMovementRow } from './report-helpers';
import {
  buildDiarioReport,
  buildIncomeStatementReport,
  buildPeriodBoundaries,
  buildSalesReportResult,
} from './reports-engine';

function movementRow(overrides: Record<string, unknown>): FinancialMovementRow {
  return {
    month: 0,
    category: FinancialMovementCategory.VENTA,
    direction: FinancialMovementDirection.EGRESO,
    taxCredit: false,
    acceptedForTax: true,
    total: '0',
    taxTotal: '0',
    ...overrides,
  } as FinancialMovementRow;
}

describe('reports-engine', () => {
  it('builds the monthly income statement from financial rows', () => {
    const { months, totals } = buildIncomeStatementReport(
      [
        movementRow({
          month: '1',
          category: FinancialMovementCategory.VENTA,
          direction: FinancialMovementDirection.INGRESO,
          total: '100.50',
          taxTotal: '19.10',
        }),
        movementRow({
          month: '1',
          category: FinancialMovementCategory.COSTO_VENTA,
          total: '60.00',
        }),
        movementRow({
          month: '1',
          category: FinancialMovementCategory.COMPRA,
          taxCredit: true,
          total: '200.00',
          taxTotal: '38.00',
        }),
        movementRow({
          month: '1',
          category: FinancialMovementCategory.GASTO_OPERACIONAL,
          taxCredit: true,
          total: '10.00',
          taxTotal: '1.90',
        }),
        movementRow({
          month: '3',
          category: FinancialMovementCategory.VENTA,
          direction: FinancialMovementDirection.INGRESO,
          total: '75.25',
          taxTotal: '14.30',
        }),
      ],
      2026,
    );

    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({
      month: 1,
      salesIncome: 100.5,
      salesTax: 19.1,
      cogs: 60,
      grossProfit: 40.5,
      expenses: 10,
      purchases: 200,
      creditTax: 39.9,
      net: 30.5,
    });
    expect(months[0].expenseDetail).toEqual(
      expect.arrayContaining([
        { type: ExpenseType.OPERATIONAL, accepted: 10, rejected: 0 },
      ]),
    );
    expect(months[2].salesIncome).toBe(75.25);
    expect(totals).toEqual({
      salesIncome: 175.75,
      salesTax: 33.4,
      cogs: 60,
      grossProfit: 115.75,
      expenses: 10,
      rejectedExpenses: 0,
      purchases: 200,
      creditTax: 39.9,
      net: 105.75,
    });
  });

  it('builds today, yesterday and month start boundaries', () => {
    // 2026-05-11T12:30:00.000Z en America/Santiago (UTC-4) es 2026-05-11 08:30:00
    const now = new Date('2026-05-11T12:30:00.000Z');
    const { todayStart, tomorrowStart, yesterdayStart, monthStart } =
      buildPeriodBoundaries(now, 'America/Santiago');

    // Medianoche del 11 de Mayo en Santiago (UTC-4) -> 2026-05-11T04:00:00.000Z
    expect(todayStart.toISOString()).toBe('2026-05-11T04:00:00.000Z');
    // Medianoche del 12 de Mayo en Santiago (UTC-4) -> 2026-05-12T04:00:00.000Z
    expect(tomorrowStart.toISOString()).toBe('2026-05-12T04:00:00.000Z');
    // Medianoche del 10 de Mayo en Santiago (UTC-4) -> 2026-05-10T04:00:00.000Z
    expect(yesterdayStart.toISOString()).toBe('2026-05-10T04:00:00.000Z');
    // Medianoche del 1 de Mayo en Santiago (UTC-4) -> 2026-05-01T04:00:00.000Z
    expect(monthStart.toISOString()).toBe('2026-05-01T04:00:00.000Z');
  });

  it('merges DTE and sale aggregates, sorts documents and applies pagination', () => {
    const document = {
      dteDocumentID: 'dte-1',
      token: 'token-1',
      folio: 100,
      status: DteDocumentStatus.EMITIDO,
      fmaPago: '1',
      total: 1000,
      documentType: 33,
      createdAt: new Date('2026-08-06T10:00:00.000Z'),
      updatedAt: new Date('2026-08-06T10:00:00.000Z'),
      store: { storeID: 'store-1', rut: '1-9', name: 'Tienda', location: null },
      payloadNormalized: { items: [] },
    } as any;
    const note = {
      saleID: 'sale-1',
      dteDocumentID: null,
      saleType: SaleType.NOTA_VENTA,
      status: SaleStatus.EMITIDA,
      folio: 1,
      fmaPago: '1',
      total: 2500,
      subtotal: 2500,
      discount: 0,
      netTotal: 2100,
      taxTotal: 400,
      cogsTotal: 800,
      receiver: null,
      items: [],
      createdAt: new Date('2026-08-06T11:00:00.000Z'),
      updatedAt: new Date('2026-08-06T11:00:00.000Z'),
      store: { storeID: 'store-1', rut: '1-9', name: 'Tienda', location: null },
    } as any;

    const result = buildSalesReportResult({
      paymentRaw: [{ key: '1', count: '1', total: '1000' }],
      statusRaw: [{ key: 'EMITIDO', count: '1', total: '1000' }],
      salePaymentRaw: [
        { key: '1', count: '2', total: '2500' },
        { key: '2', count: '1', total: '500' },
      ],
      saleStatusRaw: [{ key: 'EMITIDA', count: '2', total: '2500' }],
      todaySummary: { count: 1, total: 1000 },
      yesterdaySummary: { count: 0, total: 0 },
      monthSummary: { count: 3, total: 3500 },
      todayNotes: { count: 2, total: 2500 },
      yesterdayNotes: { count: 0, total: 0 },
      monthNotes: { count: 2, total: 2500 },
      documents: [document],
      notes: [note],
      page: 2,
      limit: 1,
      total: 1,
      notesTotal: 1,
    });

    expect(result.groupedByFmaPago).toEqual([
      { key: '1', count: 3, total: 3500 },
      { key: '2', count: 1, total: 500 },
    ]);
    expect(result.groupedByStatus).toEqual([
      { key: 'EMITIDO', count: 1, total: 1000 },
      { key: 'EMITIDA', count: 2, total: 2500 },
    ]);
    expect(result.periodSummary).toEqual({
      today: { count: 3, total: 3500 },
      yesterday: { count: 0, total: 0 },
      month: { count: 5, total: 6000 },
    });
    expect(result.sales).toEqual([
      expect.objectContaining({ dteDocumentID: 'dte-1' }),
    ]);
    expect(result.meta).toEqual({ page: 2, limit: 1, total: 2 });
  });
});

describe('buildDiarioReport', () => {
  const movement = (
    overrides: Partial<FinancialMovement>,
  ): FinancialMovement =>
    ({
      financialMovementID: 'mov-1',
      tenantID: 'tenant-1',
      storeID: 'store-1',
      date: new Date('2026-11-05T00:00:00.000Z'),
      direction: FinancialMovementDirection.EGRESO,
      category: FinancialMovementCategory.GASTO_ADMINISTRATIVO,
      amount: 10000,
      taxAmount: 1900,
      taxCredit: true,
      acceptedForTax: true,
      sourceType: FinancialMovementSourceType.EXPENSE,
      sourceID: 'exp-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }) as FinancialMovement;

  it('agrupa el mes por categoría y marca los gastos pendientes de aprobación', () => {
    const result = buildDiarioReport({
      movements: [
        movement({
          financialMovementID: 'mov-venta',
          direction: FinancialMovementDirection.INGRESO,
          category: FinancialMovementCategory.VENTA,
          amount: 100.5,
          taxAmount: 19.1,
          taxCredit: false,
          sourceType: FinancialMovementSourceType.DTE_DOCUMENT,
          sourceID: 'dte-1',
        }),
        movement({
          financialMovementID: 'mov-gasto-ok',
          amount: 10,
          taxAmount: 1.9,
          sourceID: 'exp-ok',
        }),
        movement({
          financialMovementID: 'mov-gasto-pendiente',
          category: FinancialMovementCategory.GASTO_OPERACIONAL,
          amount: 5,
          taxAmount: 0.95,
          acceptedForTax: false,
          sourceID: 'exp-pendiente',
        }),
      ],
      expenseById: new Map([
        ['exp-ok', { name: 'Limpieza', approved: true }],
        ['exp-pendiente', { name: 'Insumos', approved: false }],
      ]),
      dteFolioById: new Map([['dte-1', 123]]),
      saleFolioById: new Map(),
      mes: '2026-11',
    });

    expect(result.mes).toBe('2026-11');
    expect(result.totales).toEqual({
      ingresos: 100.5,
      egresos: 15,
      neto: 85.5,
      totalIva: 21.95,
      creditoFiscal: 2.85,
    });
    expect(result.pendientesAprobacion).toBe(1);
    expect(result.movimientos).toHaveLength(3);
    expect(result.movimientos[0]).toMatchObject({
      origenDetalle: 'DTE folio 123',
    });
    expect(result.movimientos[1]).toMatchObject({
      origenDetalle: 'Limpieza',
      gastoId: 'exp-ok',
      gastoAprobado: true,
    });
    expect(result.movimientos[2]).toMatchObject({
      origenDetalle: 'Insumos',
      gastoAprobado: false,
    });
    const gastosAdmin = result.resumen.find(
      (item) =>
        item.categoria === FinancialMovementCategory.GASTO_ADMINISTRATIVO,
    );
    expect(gastosAdmin).toMatchObject({
      cantidadMovimientos: 1,
      total: 10,
      creditoFiscal: 1.9,
      aceptado: 10,
      rechazado: 0,
    });
  });

  it('devuelve las 6 categorías en cero cuando el mes no tiene movimientos', () => {
    const result = buildDiarioReport({
      movements: [],
      expenseById: new Map(),
      dteFolioById: new Map(),
      saleFolioById: new Map(),
      mes: '2026-11',
    });

    expect(result.resumen).toHaveLength(6);
    expect(result.resumen.every((item) => item.total === 0)).toBe(true);
    expect(result.totales).toEqual({
      ingresos: 0,
      egresos: 0,
      neto: 0,
      totalIva: 0,
      creditoFiscal: 0,
    });
    expect(result.pendientesAprobacion).toBe(0);
    expect(result.movimientos).toEqual([]);
  });
});
