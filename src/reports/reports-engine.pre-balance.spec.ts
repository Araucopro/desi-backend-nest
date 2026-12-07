import { FinancialMovementCategory } from '../financial-movements/entities/financial-movement.entity';
import { ExpenseType } from '../expenses/entities/expense.entity';
import { FinancialMovementRow } from './report-helpers';
import {
  buildIncomeStatementReport,
  buildPreBalanceReport,
  toFixedAssetDto,
} from './reports-engine';
import { PreBalanceDatosDto } from './dto/pre-balance-datos.dto';

function movementRow(overrides: Record<string, unknown>): FinancialMovementRow {
  return {
    month: 0,
    category: FinancialMovementCategory.VENTA,
    direction: 'INGRESO',
    taxCredit: false,
    acceptedForTax: true,
    total: '0',
    taxTotal: '0',
    ...overrides,
  } as FinancialMovementRow;
}

function datos(
  overrides: Partial<PreBalanceDatosDto> = {},
): PreBalanceDatosDto {
  return {
    anio: 2026,
    storeId: null,
    capitalSocial: 12000000,
    remanenteIvaAnterior: 0,
    utilidadesAcumuladas: 0,
    clientes: 0,
    proveedores: 0,
    honorariosAdicionales: 0,
    reservas: 0,
    guardado: false,
    ...overrides,
  };
}

function incomeStatement2026() {
  return buildIncomeStatementReport(
    [
      movementRow({
        month: '1',
        category: FinancialMovementCategory.VENTA,
        direction: 'INGRESO',
        total: '1000000',
        taxTotal: '190000',
        storeID: 'store-1',
      }),
      movementRow({
        month: '1',
        category: FinancialMovementCategory.COSTO_VENTA,
        total: '600000',
        storeID: 'store-1',
      }),
      movementRow({
        month: '2',
        category: FinancialMovementCategory.GASTO_OPERACIONAL,
        taxCredit: true,
        total: '100000',
        taxTotal: '19000',
        storeID: 'store-1',
      }),
      movementRow({
        month: '2',
        category: FinancialMovementCategory.GASTO_ADMINISTRATIVO,
        acceptedForTax: false,
        total: '50000',
        storeID: 'store-1',
      }),
    ],
    2026,
  );
}

describe('buildPreBalanceReport', () => {
  it('arma Tab 1, Tab 2 y provisiones fiscales de un año con movimientos', () => {
    const result = buildPreBalanceReport({
      anio: 2026,
      incomeStatement: incomeStatement2026(),
      inventario: 500000,
      caja: 120000,
      datos: datos({
        remanenteIvaAnterior: 10000,
        clientes: 300000,
        proveedores: 200000,
        utilidadesAcumuladas: 400000,
        guardado: true,
      }),
      activosFijos: [
        {
          id: 'af-1',
          storeID: 'store-1',
          descripcion: 'Estanterías',
          valorOriginal: 1000000,
          depAnual: 20,
          vidaUtilMeses: 60,
        },
      ],
      ppmPorTienda: [
        { storeId: 'store-1', ppmPorcentaje: 1, ventasBrutas: 1000000 },
      ],
    });

    expect(result.anio).toBe(2026);
    // Fiscal: PPM 1% de las ventas brutas; Primera Categoría 12,5% de la
    // utilidad neta (2026, calendario 2025–2027): neta = 1000000 − 600000
    // (CMV) − 100000 (operacionales aceptados) = 300000.
    expect(result.fiscal.ppmPorcentaje).toBe(1);
    expect(result.fiscal.ppmEstimado).toBe(10000);
    expect(result.fiscal.primeraCategoria).toEqual({
      tasa: 12.5,
      base: 300000,
      provision: 37500,
      porTienda: [],
    });
    expect(result.fiscal.ivaPorcentaje).toBe(19);
    // Remanente IVA: máx(0, 10000 + 19000 − 190000) = 0.
    // Tab 2: activo = caja 120000 + clientes 300000 + mercadería 500000
    // + PPM 10000 + remanente 0 + estanterías a valor libro 800000.
    expect(result.tab2.totales.activo).toBe(1730000);
    expect(result.tab2.totales.pasivo).toBe(12600000);
    // Pérdida: CMV 600000 + operacionales 100000 + administrativos 0
    // (rechazado, no entra) + honorarios 0 = 700000. Ganancia: ventas.
    expect(result.tab2.totales.perdida).toBe(700000);
    expect(result.tab2.totales.ganancia).toBe(1000000);
    expect(result.tab2.totales.utilidadEjercicio).toBe(300000);
    expect(result.tab2.totales.gastosRechazados).toBe(50000);
    expect(result.tab2.perdida).toEqual([
      { concepto: 'Costo de ventas (CMV)', monto: 600000 },
      { concepto: 'Gastos operacionales', monto: 100000 },
    ]);
    expect(result.tab2.ganancia).toEqual([
      { concepto: 'Ventas (brutas)', monto: 1000000 },
    ]);
    expect(result.tab2.sumasIguales).toEqual({
      izquierda: 2430000,
      derecha: 13600000,
    });
    expect(result.tab2.cuadrado).toBe(false);
    expect(result.tab2.descuadre).toBe(-10870000);
    // Tab 1: activos = inventario 500000 + fijos 800000 = 1300000;
    // pasivos = proveedores 200000; utilidades retenidas = 400000 +
    // utilidad 300000 = 700000; capital social derivado = 1300000 −
    // 200000 − 700000 = 400000. El Tab 1 siempre cuadra.
    expect(result.tab1.activos.total).toBe(1300000);
    expect(result.tab1.pasivos.total).toBe(200000);
    expect(result.tab1.patrimonio).toEqual({
      utilidadesRetenidas: 700000,
      reservas: 0,
      capitalSocial: 400000,
      total: 1100000,
    });
    expect(result.tab1.descuadre).toBe(0);
    expect(result.tab1.cuadrado).toBe(true);
    // Activo fijo: depreciación lineal 20% de 1000000.
    expect(result.activosFijos).toEqual([
      {
        id: 'af-1',
        storeId: 'store-1',
        descripcion: 'Estanterías',
        valorOriginal: 1000000,
        depAnual: 20,
        depAnio: 200000,
        valorLibro: 800000,
        vidaUtilMeses: 60,
      },
    ]);
    expect(result.advertencias.length).toBeGreaterThan(0);
  });

  it('conserva el reverso del costo de una venta de un a?o anterior', () => {
    const statement = buildIncomeStatementReport(
      [
        movementRow({
          month: '1',
          category: FinancialMovementCategory.VENTA,
          total: '-1000',
          taxTotal: '-190',
        }),
        movementRow({
          month: '1',
          category: FinancialMovementCategory.COSTO_VENTA,
          total: '-600',
        }),
      ],
      2027,
    );
    const report = buildPreBalanceReport({
      anio: 2027,
      incomeStatement: statement,
      inventario: 0,
      caja: 0,
      datos: datos({ anio: 2027 }),
      activosFijos: [],
      ppmPorTienda: [],
    });
    expect(report.tab2.perdida).toEqual([
      { concepto: 'Costo de ventas (CMV)', monto: -600 },
    ]);
    expect(report.tab2.totales.utilidadEjercicio).toBe(-400);
    expect(report.tab2.totales.utilidadEjercicio).toBe(statement.totals.net);
    expect(report.tab1.patrimonio.utilidadesRetenidas).toBe(-400);
  });

  it('usa la tasa PPM guardada por tienda y marca null si difieren', () => {
    const result = buildPreBalanceReport({
      anio: 2026,
      incomeStatement: incomeStatement2026(),
      inventario: 0,
      caja: 0,
      datos: datos(),
      activosFijos: [],
      ppmPorTienda: [
        { storeId: 'store-1', ppmPorcentaje: 2.5, ventasBrutas: 1000000 },
        { storeId: 'store-2', ppmPorcentaje: 1, ventasBrutas: 500000 },
      ],
    });

    expect(result.fiscal.ppmPorcentaje).toBeNull();
    expect(result.fiscal.ppmEstimado).toBe(30000);
    expect(result.fiscal.ppmPorTienda).toEqual([
      {
        storeId: 'store-1',
        ppmPorcentaje: 2.5,
        ventasBrutas: 1000000,
        ppmEstimado: 25000,
      },
      {
        storeId: 'store-2',
        ppmPorcentaje: 1,
        ventasBrutas: 500000,
        ppmEstimado: 5000,
      },
    ]);
  });

  it('aplica el calendario de Primera Categoría por año', () => {
    const base = {
      incomeStatement: incomeStatement2026(),
      inventario: 0,
      caja: 0,
      datos: datos(),
      activosFijos: [],
      ppmPorTienda: [],
    };
    expect(
      buildPreBalanceReport({ ...base, anio: 2028 }).fiscal.primeraCategoria
        .tasa,
    ).toBe(15);
    expect(
      buildPreBalanceReport({ ...base, anio: 2029 }).fiscal.primeraCategoria
        .tasa,
    ).toBe(25);
  });

  it('usa la tasa de Primera Categoría de configuración por tienda (Semi 27%, Transparente 0%, override)', () => {
    const base = {
      anio: 2026,
      incomeStatement: incomeStatement2026(),
      inventario: 0,
      caja: 0,
      datos: datos(),
      activosFijos: [],
      ppmPorTienda: [],
    };
    // Semi Integrado: 27% sobre la utilidad neta de la tienda.
    expect(
      buildPreBalanceReport({
        ...base,
        primeraCategoriaPorTienda: [
          { storeId: 'store-1', tasa: 27, base: 300000 },
        ],
      }).fiscal.primeraCategoria,
    ).toEqual({
      tasa: 27,
      base: 300000,
      provision: 81000,
      porTienda: [
        { storeId: 'store-1', tasa: 27, base: 300000, provision: 81000 },
      ],
    });
    // Pro Pyme Transparente: provisión $0 a nivel empresa.
    expect(
      buildPreBalanceReport({
        ...base,
        primeraCategoriaPorTienda: [
          { storeId: 'store-1', tasa: 0, base: 300000 },
        ],
      }).fiscal.primeraCategoria.provision,
    ).toBe(0);
    // Override del contador: manda la tasa guardada.
    expect(
      buildPreBalanceReport({
        ...base,
        primeraCategoriaPorTienda: [
          { storeId: 'store-1', tasa: 10, base: 300000 },
        ],
      }).fiscal.primeraCategoria,
    ).toMatchObject({ tasa: 10, provision: 30000 });
    // Pérdida: base 0, sin provisión.
    expect(
      buildPreBalanceReport({
        ...base,
        primeraCategoriaPorTienda: [
          { storeId: 'store-1', tasa: 27, base: -50000 },
        ],
      }).fiscal.primeraCategoria,
    ).toMatchObject({ base: 0, provision: 0 });
  });

  it('con varias tiendas de tasas distintas marca tasa null y suma provisiones', () => {
    const result = buildPreBalanceReport({
      anio: 2026,
      incomeStatement: incomeStatement2026(),
      inventario: 0,
      caja: 0,
      datos: datos(),
      activosFijos: [],
      ppmPorTienda: [],
      primeraCategoriaPorTienda: [
        { storeId: 'store-1', tasa: 12.5, base: 300000 },
        { storeId: 'store-2', tasa: 27, base: 100000 },
      ],
    });
    expect(result.fiscal.primeraCategoria.tasa).toBeNull();
    expect(result.fiscal.primeraCategoria.base).toBe(400000);
    expect(result.fiscal.primeraCategoria.provision).toBe(37500 + 27000);
    expect(result.fiscal.primeraCategoria.porTienda).toHaveLength(2);
  });

  it('devuelve ceros y el Tab 1 cuadrado en un año sin movimientos', () => {
    const result = buildPreBalanceReport({
      anio: 2026,
      incomeStatement: buildIncomeStatementReport([], 2026),
      inventario: 0,
      caja: 0,
      datos: datos(),
      activosFijos: [],
      ppmPorTienda: [],
    });

    expect(result.tab2.totales).toEqual({
      activo: 0,
      pasivo: 12000000,
      perdida: 0,
      ganancia: 0,
      utilidadEjercicio: 0,
      gastosRechazados: 0,
    });
    expect(result.tab2.cuadrado).toBe(false);
    expect(result.tab1.cuadrado).toBe(true);
    expect(result.tab1.patrimonio.capitalSocial).toBe(0);
    expect(result.fiscal.ppmPorcentaje).toBeNull();
    expect(result.fiscal.ppmEstimado).toBe(0);
  });

  it('el remanente IVA acumula el crédito fiscal del año', () => {
    const result = buildPreBalanceReport({
      anio: 2026,
      incomeStatement: buildIncomeStatementReport(
        [
          movementRow({
            month: '1',
            category: FinancialMovementCategory.VENTA,
            direction: 'INGRESO',
            total: '100000',
            taxTotal: '19000',
          }),
          movementRow({
            month: '1',
            category: FinancialMovementCategory.COMPRA,
            taxCredit: true,
            total: '200000',
            taxTotal: '38000',
          }),
        ],
        2026,
      ),
      inventario: 0,
      caja: 0,
      datos: datos({ remanenteIvaAnterior: 5000 }),
      activosFijos: [],
      ppmPorTienda: [],
    });

    // 5000 + 38000 − 19000 = 24000.
    expect(result.tab2.activo).toContainEqual({
      concepto: 'Remanente crédito fiscal IVA',
      monto: 24000,
    });
  });
});

describe('toFixedAssetDto', () => {
  it('calcula depreciación lineal y valor libro sin bajar de cero', () => {
    expect(
      toFixedAssetDto({
        id: 'af-1',
        storeID: 'store-1',
        descripcion: 'POS',
        valorOriginal: 300000,
        depAnual: 33,
        vidaUtilMeses: 36,
      }),
    ).toEqual({
      id: 'af-1',
      storeId: 'store-1',
      descripcion: 'POS',
      valorOriginal: 300000,
      depAnual: 33,
      depAnio: 99000,
      valorLibro: 201000,
      vidaUtilMeses: 36,
    });
    expect(
      toFixedAssetDto({
        id: 'af-2',
        storeID: 'store-1',
        descripcion: 'Viejo',
        valorOriginal: 100000,
        depAnual: 150,
        vidaUtilMeses: null,
      }),
    ).toMatchObject({ depAnio: 150000, valorLibro: 0 });
  });

  it('aplica la regla de caja a los montos con centavos', () => {
    // 100000.5 → 100000 (de 5 hacia abajo se redondea abajo).
    expect(
      toFixedAssetDto({
        id: 'af-3',
        storeID: 'store-1',
        descripcion: 'Con centavos',
        valorOriginal: 100000.5,
        depAnual: 10,
      }),
    ).toMatchObject({ valorOriginal: 100000, depAnio: 10000 });
  });
});

describe('expenseDetail en el estado de resultados', () => {
  it('separa los gastos por tipo para el Tab 2', () => {
    const { months } = incomeStatement2026();
    expect(months[1].expenseDetail).toEqual([
      { type: ExpenseType.FINANCIAL, accepted: 0, rejected: 0 },
      { type: ExpenseType.OPERATIONAL, accepted: 100000, rejected: 0 },
      { type: ExpenseType.ADMINISTRATIVE, accepted: 0, rejected: 50000 },
    ]);
  });
});
