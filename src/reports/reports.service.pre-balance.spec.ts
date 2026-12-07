import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { EntityManager } from 'typeorm';
import {
  ACCOUNTING_ADMIN_ABILITY,
  ACCOUNTING_STORE_ABILITY,
  ACCOUNTING_USER,
} from '../test/accounting.fixtures';

function movementRow(overrides: Record<string, unknown>) {
  return {
    month: '1',
    category: 'VENTA',
    direction: 'INGRESO',
    taxCredit: false,
    acceptedForTax: true,
    total: '0',
    taxTotal: '0',
    storeID: 'store-1',
    ...overrides,
  };
}

function createMovementRepoMock(rows: Array<Record<string, unknown>>) {
  return {
    createQueryBuilder: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(rows),
    }),
  };
}

function createInventoryRepoMock(rows: Array<Record<string, unknown>>) {
  return {
    createQueryBuilder: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(rows),
    }),
  };
}

function createCashSessionRepoMock(rows: Array<Record<string, unknown>>) {
  return {
    createQueryBuilder: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setParameters: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(rows),
    }),
  };
}

function createFindRepoMock(rows: Array<Record<string, unknown>> = []) {
  return {
    find: jest.fn().mockResolvedValue(rows),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((values: Record<string, unknown>) => ({ ...values })),
    save: jest.fn(async (values: Record<string, unknown>) => ({
      id: 'generated-id',
      ...values,
    })),
    remove: jest.fn().mockResolvedValue(undefined),
  };
}

function buildService(deps: {
  movements?: Array<Record<string, unknown>>;
  inventory?: Array<Record<string, unknown>>;
  caja?: Array<Record<string, unknown>>;
  stores?: Array<Record<string, unknown>>;
  datosRow?: Record<string, unknown> | null;
  activos?: Array<Record<string, unknown>>;
  activoRow?: Record<string, unknown> | null;
  assignedStoreIDs?: string[];
}) {
  const movementsRepo = createMovementRepoMock(deps.movements ?? []);
  const storeProductRepo = createInventoryRepoMock(deps.inventory ?? []);
  const cashSessionRepo = createCashSessionRepoMock(deps.caja ?? []);
  const storeRepo = createFindRepoMock(deps.stores ?? []);
  const datosRepo = createFindRepoMock();
  datosRepo.findOne = jest
    .fn()
    .mockResolvedValue(deps.datosRow ?? null) as never;
  const activosRepo = createFindRepoMock(deps.activos ?? []);
  activosRepo.findOne = jest
    .fn()
    .mockResolvedValue(deps.activoRow ?? null) as never;

  const assignmentQuery = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawMany: jest
      .fn()
      .mockResolvedValue(
        (deps.assignedStoreIDs ?? []).map((storeID) => ({ storeID })),
      ),
  };
  const repositories: Record<string, unknown> = {
    FinancialMovement: movementsRepo,
    StoreProduct: storeProductRepo,
    CashRegisterSession: cashSessionRepo,
    Store: storeRepo,
    PreBalanceData: datosRepo,
    FixedAsset: activosRepo,
    UserStore: { createQueryBuilder: () => assignmentQuery },
  };
  const manager = {
    getRepository: (target: { name: string }) => repositories[target.name],
  } as unknown as EntityManager;
  const transactionRunner = {
    run: (callback: (manager: EntityManager) => Promise<unknown>) =>
      callback(manager),
  };

  const service = new ReportsService(
    createFindRepoMock() as never,
    movementsRepo as never,
    createFindRepoMock() as never,
    createFindRepoMock() as never,
    undefined,
    transactionRunner as never,
    datosRepo as never,
    activosRepo as never,
    storeRepo as never,
    storeProductRepo as never,
    cashSessionRepo as never,
    createFindRepoMock() as never,
    createFindRepoMock() as never,
  );

  return {
    service,
    movementsRepo,
    storeProductRepo,
    cashSessionRepo,
    storeRepo,
    datosRepo,
    activosRepo,
  };
}

const SALES_2026 = [
  movementRow({
    month: '1',
    category: 'VENTA',
    direction: 'INGRESO',
    total: '1000000',
    taxTotal: '190000',
    storeID: 'store-1',
  }),
  movementRow({
    month: '1',
    category: 'COSTO_VENTA',
    total: '600000',
    storeID: 'store-1',
  }),
];

describe('ReportsService Pre-Balance', () => {
  describe('getPreBalance', () => {
    it('arma el Pre-Balance anual con inventario, caja, datos y PPM de la tienda', async () => {
      const { service } = buildService({
        movements: SALES_2026,
        inventory: [{ storeID: 'store-1', total: '500000' }],
        caja: [{ openingBalance: '100000', net: '20000' }],
        stores: [{ storeID: 'store-1', ppmRate: 2.5 }],
        datosRow: {
          anio: 2026,
          storeID: 'store-1',
          capitalSocial: 12000000,
          remanenteIvaAnterior: 0,
          utilidadesAcumuladas: 0,
          clientes: 300000,
          proveedores: 200000,
          honorariosAdicionales: 0,
          reservas: 0,
        },
        activos: [
          {
            id: 'af-1',
            storeID: 'store-1',
            descripcion: 'Estanterías',
            valorOriginal: 1000000,
            depAnual: 20,
            vidaUtilMeses: 60,
          },
        ],
      });

      const result = await service.getPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(result.anio).toBe(2026);
      expect(result.storeId).toBe('store-1');
      expect(result.datos.guardado).toBe(true);
      expect(result.datos.clientes).toBe(300000);
      // PPM: tasa guardada 2,5% × ventas 1000000 = 25000.
      expect(result.fiscal.ppmPorcentaje).toBe(2.5);
      expect(result.fiscal.ppmEstimado).toBe(25000);
      // Caja: apertura 100000 + movimientos netos 20000 = 120000.
      expect(result.tab2.activo).toContainEqual({
        concepto: 'Caja',
        monto: 120000,
      });
      expect(result.tab2.activo).toContainEqual({
        concepto: 'Mercadería',
        monto: 500000,
      });
      expect(result.tab2.totales.ganancia).toBe(1000000);
      expect(result.tab2.totales.perdida).toBe(600000);
      expect(result.tab2.totales.utilidadEjercicio).toBe(400000);
      expect(result.activosFijos).toHaveLength(1);
      expect(result.activosFijos[0]).toMatchObject({
        descripcion: 'Estanterías',
        valorLibro: 800000,
      });
    });

    it('usa el default 1,0% de PPM cuando la tienda no tiene tasa guardada', async () => {
      const { service } = buildService({
        movements: SALES_2026,
        stores: [{ storeID: 'store-1', ppmRate: null }],
      });

      const result = await service.getPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(result.fiscal.ppmPorcentaje).toBe(1);
      expect(result.fiscal.ppmEstimado).toBe(10000);
    });

    it.each([
      // [config guardada, tasa esperada, provisión sobre utilidad 400000]
      [{}, 12.5, 50000],
      [{ taxRegime: 'pro_pyme_general' }, 12.5, 50000],
      [{ taxRegime: 'semi_integrado' }, 27, 108000],
      [{ taxRegime: 'pro_pyme_transparente' }, 0, 0],
      [{ taxRegime: 'semi_integrado', primeraCategoriaRate: 10 }, 10, 40000],
      [{ primeraCategoriaRate: 0 }, 0, 0],
    ])(
      'Primera Categoría según configuración de la tienda: %o → %s%%',
      async (config, tasa, provision) => {
        const { service } = buildService({
          movements: SALES_2026,
          stores: [{ storeID: 'store-1', ppmRate: null, ...config }],
        });

        const result = await service.getPreBalance(
          { anio: 2026, storeId: 'store-1' },
          ACCOUNTING_USER,
          ACCOUNTING_ADMIN_ABILITY,
        );

        expect(result.fiscal.primeraCategoria).toEqual({
          tasa,
          base: 400000,
          provision,
          porTienda: [{ storeId: 'store-1', tasa, base: 400000, provision }],
        });
        expect(result.fiscal.ivaPorcentaje).toBe(19);
      },
    );

    it('devuelve los datos por defecto cuando no hay fila guardada', async () => {
      const { service } = buildService({ movements: [] });

      const result = await service.getPreBalance(
        { anio: 2026 },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(result.datos).toMatchObject({
        anio: 2026,
        capitalSocial: 12000000,
        remanenteIvaAnterior: 0,
        guardado: false,
      });
      expect(result.tab1.cuadrado).toBe(true);
      expect(result.fiscal.ppmPorTienda).toEqual([]);
    });

    it('limita la consulta al año pedido en la zona horaria del tenant', async () => {
      const { service, movementsRepo } = buildService({ movements: [] });

      await service.getPreBalance(
        { anio: 2026 },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      const qb = movementsRepo.createQueryBuilder.mock.results[0].value;
      expect(qb.where).toHaveBeenCalledWith('movement.tenantID = :tenantID', {
        tenantID: ACCOUNTING_USER.tenantId,
      });
      const whereCall = qb.andWhere.mock.calls[0];
      expect(String(whereCall[1].start)).toContain('2026-01-01');
      expect(String(whereCall[1].end)).toContain('2027-01-01');
    });
  });

  describe('getDatosPreBalance / upsertDatosPreBalance', () => {
    it('devuelve los datos guardados de la tienda', async () => {
      const { service } = buildService({
        datosRow: {
          anio: 2026,
          storeID: 'store-1',
          capitalSocial: 5000000,
          remanenteIvaAnterior: 1000,
          utilidadesAcumuladas: 2000,
          clientes: 3000,
          proveedores: 4000,
          honorariosAdicionales: 5000,
          reservas: 6000,
        },
      });

      const result = await service.getDatosPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(result).toMatchObject({
        anio: 2026,
        storeId: 'store-1',
        capitalSocial: 5000000,
        reservas: 6000,
        guardado: true,
      });
    });

    it('crea la fila cuando no existe y actualiza solo los campos enviados', async () => {
      const { service, datosRepo } = buildService({});

      const result = await service.upsertDatosPreBalance(
        { anio: 2026, storeId: 'store-1', clientes: 150000 },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(datosRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantID: ACCOUNTING_USER.tenantId,
          anio: 2026,
          storeID: 'store-1',
        }),
      );
      expect(datosRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ clientes: 150000 }),
      );
      expect(result.clientes).toBe(150000);
      expect(result.guardado).toBe(true);
    });

    it('rechaza guardar datos sin tienda si el usuario no es administrador', async () => {
      const { service } = buildService({});

      await expect(
        service.upsertDatosPreBalance(
          { anio: 2026, clientes: 100 },
          ACCOUNTING_USER,
          ACCOUNTING_STORE_ABILITY,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('alcance de los datos del per?odo', () => {
    it.each([[], ['store-1']])(
      'rechaza consultas globales sin bypass incluso con tiendas asignadas: %j',
      async (...assignedStoreIDs: string[]) => {
        const { service, datosRepo, movementsRepo } = buildService({
          assignedStoreIDs,
        });
        await expect(
          service.getDatosPreBalance(
            { anio: 2026 },
            ACCOUNTING_USER,
            ACCOUNTING_STORE_ABILITY,
          ),
        ).rejects.toBeInstanceOf(ForbiddenException);
        await expect(
          service.getPreBalance(
            { anio: 2026 },
            ACCOUNTING_USER,
            ACCOUNTING_STORE_ABILITY,
          ),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(datosRepo.findOne).not.toHaveBeenCalled();
        expect(movementsRepo.createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('no consulta datos globales al faltar la fila de una tienda autorizada', async () => {
      const { service, datosRepo } = buildService({
        assignedStoreIDs: ['store-1'],
      });
      datosRepo.findOne.mockResolvedValueOnce(null).mockResolvedValue({
        anio: 2026,
        storeID: null,
        capitalSocial: 90000000,
        clientes: 15000000,
      } as never);
      const result = await service.getDatosPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_STORE_ABILITY,
      );
      expect(result).toMatchObject({
        storeId: 'store-1',
        guardado: false,
        clientes: 0,
      });
      expect(datosRepo.findOne).toHaveBeenCalledTimes(1);
      expect(datosRepo.findOne).toHaveBeenCalledWith({
        where: {
          tenantID: ACCOUNTING_USER.tenantId,
          anio: 2026,
          storeID: 'store-1',
        },
      });
    });

    it('no usa datos globales en el reporte de una tienda con alcance limitado', async () => {
      const { service, datosRepo } = buildService({
        assignedStoreIDs: ['store-1'],
      });
      const result = await service.getPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_STORE_ABILITY,
      );
      expect(result.datos).toMatchObject({
        storeId: 'store-1',
        guardado: false,
      });
      expect(datosRepo.findOne).toHaveBeenCalledTimes(1);
    });

    it('rechaza una tienda que no est? asignada', async () => {
      const { service, datosRepo } = buildService({
        assignedStoreIDs: ['store-1'],
      });
      await expect(
        service.getDatosPreBalance(
          { anio: 2026, storeId: 'store-2' },
          ACCOUNTING_USER,
          ACCOUNTING_STORE_ABILITY,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.getPreBalance(
          { anio: 2026, storeId: 'store-2' },
          ACCOUNTING_USER,
          ACCOUNTING_STORE_ABILITY,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(datosRepo.findOne).not.toHaveBeenCalled();
    });

    it('conserva el respaldo del tenant para administradores con alcance global', async () => {
      const { service, datosRepo } = buildService({});
      datosRepo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        anio: 2026,
        storeID: null,
        capitalSocial: 90000000,
        clientes: 15000000,
      } as never);
      const result = await service.getDatosPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );
      expect(result).toMatchObject({
        storeId: null,
        guardado: true,
        clientes: 15000000,
      });
      expect(datosRepo.findOne).toHaveBeenCalledTimes(2);
    });
  });

  describe('activos fijos', () => {
    it('lista los activos con depreciación y valor libro', async () => {
      const { service } = buildService({
        activos: [
          {
            id: 'af-1',
            storeID: 'store-1',
            descripcion: 'POS',
            valorOriginal: 300000,
            depAnual: 33,
            vidaUtilMeses: 36,
          },
        ],
      });

      const result = await service.listActivosFijos(
        { storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(result).toEqual([
        {
          id: 'af-1',
          storeId: 'store-1',
          descripcion: 'POS',
          valorOriginal: 300000,
          depAnual: 33,
          depAnio: 99000,
          valorLibro: 201000,
          vidaUtilMeses: 36,
        },
      ]);
    });

    it('crea el activo para la tienda indicada', async () => {
      const { service, activosRepo } = buildService({});

      const result = await service.createActivoFijo(
        {
          storeId: 'store-1',
          descripcion: 'Estanterías',
          valorOriginal: 1000000,
          depAnual: 20,
          vidaUtilMeses: 60,
        },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(activosRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantID: ACCOUNTING_USER.tenantId,
          storeID: 'store-1',
          descripcion: 'Estanterías',
        }),
      );
      expect(result).toMatchObject({
        descripcion: 'Estanterías',
        depAnio: 200000,
        valorLibro: 800000,
      });
    });

    it('actualiza solo los campos enviados y devuelve 404 si no existe', async () => {
      const { service, activosRepo } = buildService({
        activoRow: {
          id: 'af-1',
          storeID: 'store-1',
          descripcion: 'POS',
          valorOriginal: 300000,
          depAnual: 33,
          vidaUtilMeses: 36,
        },
      });

      const result = await service.updateActivoFijo(
        'af-1',
        { depAnual: 50 },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      );

      expect(activosRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ depAnual: 50, descripcion: 'POS' }),
      );
      expect(result).toMatchObject({ depAnio: 150000, valorLibro: 150000 });

      const { service: serviceSinActivo } = buildService({});
      await expect(
        serviceSinActivo.updateActivoFijo(
          'af-inexistente',
          { depAnual: 50 },
          ACCOUNTING_USER,
          ACCOUNTING_ADMIN_ABILITY,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('elimina el activo y devuelve 404 si no existe', async () => {
      const { service, activosRepo } = buildService({
        activoRow: {
          id: 'af-1',
          storeID: 'store-1',
          descripcion: 'POS',
          valorOriginal: 300000,
          depAnual: 33,
        },
      });

      await expect(
        service.deleteActivoFijo(
          'af-1',
          ACCOUNTING_USER,
          ACCOUNTING_ADMIN_ABILITY,
        ),
      ).resolves.toEqual({ eliminado: true });
      expect(activosRepo.remove).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'af-1' }),
      );

      const { service: serviceSinActivo } = buildService({});
      await expect(
        serviceSinActivo.deleteActivoFijo(
          'af-inexistente',
          ACCOUNTING_USER,
          ACCOUNTING_ADMIN_ABILITY,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
