import { Test, TestingModule } from '@nestjs/testing';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import {
  ACCOUNTING_ADMIN_ABILITY,
  ACCOUNTING_USER,
} from '../test/accounting.fixtures';

describe('ReportsController', () => {
  let controller: ReportsController;
  const mockService = {
    getIncomeStatement: jest.fn().mockResolvedValue({ foo: 'bar' }),
    getDiario: jest.fn().mockResolvedValue({ foo: 'bar' }),
    getPreBalance: jest.fn().mockResolvedValue({ foo: 'bar' }),
    getDatosPreBalance: jest.fn().mockResolvedValue({ foo: 'bar' }),
    upsertDatosPreBalance: jest.fn().mockResolvedValue({ foo: 'bar' }),
    listActivosFijos: jest.fn().mockResolvedValue({ foo: 'bar' }),
    createActivoFijo: jest.fn().mockResolvedValue({ foo: 'bar' }),
    updateActivoFijo: jest.fn().mockResolvedValue({ foo: 'bar' }),
    deleteActivoFijo: jest.fn().mockResolvedValue({ foo: 'bar' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [{ provide: ReportsService, useValue: mockService }],
    }).compile();

    controller = module.get<ReportsController>(ReportsController);
  });

  it('delegates to the income statement service', async () => {
    expect(await controller.incomeStatement({} as any)).toEqual({ foo: 'bar' });
    expect(mockService.getIncomeStatement).toHaveBeenCalledWith({} as any);
  });

  it('delegates to the diario service', async () => {
    expect(
      await controller.diario(
        { mes: '2026-11' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({
      foo: 'bar',
    });
    expect(mockService.getDiario).toHaveBeenCalledWith(
      {
        mes: '2026-11',
      },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );
  });

  it('delegates to the pre-balance service', async () => {
    expect(
      await controller.preBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.getPreBalance).toHaveBeenCalledWith(
      { anio: 2026, storeId: 'store-1' },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );
  });

  it('delegates the pre-balance period data read and write', async () => {
    expect(
      await controller.datosPreBalance(
        { anio: 2026, storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.getDatosPreBalance).toHaveBeenCalledWith(
      { anio: 2026, storeId: 'store-1' },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );

    expect(
      await controller.upsertDatosPreBalance(
        { anio: 2026, storeId: 'store-1', clientes: 100 },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.upsertDatosPreBalance).toHaveBeenCalledWith(
      { anio: 2026, storeId: 'store-1', clientes: 100 },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );
  });

  it('delegates the fixed assets CRUD', async () => {
    expect(
      await controller.listActivosFijos(
        { storeId: 'store-1' },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.listActivosFijos).toHaveBeenCalledWith(
      { storeId: 'store-1' },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );

    expect(
      await controller.createActivoFijo(
        {
          storeId: 'store-1',
          descripcion: 'Estanterías',
          valorOriginal: 1000000,
          depAnual: 20,
        },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.createActivoFijo).toHaveBeenCalledWith(
      {
        storeId: 'store-1',
        descripcion: 'Estanterías',
        valorOriginal: 1000000,
        depAnual: 20,
      },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );

    expect(
      await controller.updateActivoFijo(
        'af-1',
        { depAnual: 50 },
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.updateActivoFijo).toHaveBeenCalledWith(
      'af-1',
      { depAnual: 50 },
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );

    expect(
      await controller.deleteActivoFijo(
        'af-1',
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).toEqual({ foo: 'bar' });
    expect(mockService.deleteActivoFijo).toHaveBeenCalledWith(
      'af-1',
      ACCOUNTING_USER,
      ACCOUNTING_ADMIN_ABILITY,
    );
  });
});
