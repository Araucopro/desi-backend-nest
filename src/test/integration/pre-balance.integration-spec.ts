import { randomUUID } from 'node:crypto';
import { FixPreBalanceSchema1795805000000 } from '../../datasource/migrations/1795805000000-FixPreBalanceSchema';
import { PreBalanceData } from '../../reports/entities/pre-balance-data.entity';
import { FixedAsset } from '../../reports/entities/fixed-asset.entity';
import {
  prepareTestDatabase,
  runInTenant,
  teardownTestDatabase,
  TestDatabase,
} from './database.util';

describe('Persistencia del Pre-Balance (PostgreSQL)', () => {
  let context: TestDatabase;
  beforeAll(async () => {
    context = await prepareTestDatabase();
  });
  afterAll(async () => {
    if (context) await teardownTestDatabase(context);
  });

  it('actualiza el esquema original sin perder los datos enteros existentes', async () => {
    await runInTenant(context.owner, context.tenantID, async (manager) => {
      const runner = manager.queryRunner!;
      const migration = new FixPreBalanceSchema1795805000000();
      await migration.down(runner);
      const id = randomUUID();
      await manager.query(
        'INSERT INTO "PreBalanceData" ("id", "tenantID", "anio", "clientes") VALUES ($1, $2, 2025, 1500)',
        [id, context.tenantID],
      );
      await migration.up(runner);
      const row = await manager
        .getRepository(PreBalanceData)
        .findOneByOrFail({ id });
      expect(row.clientes).toBe(1500);
      expect(row.createdAt).toBeInstanceOf(Date);
      expect(row.updatedAt).toBeInstanceOf(Date);
    });
  });

  it('guarda y lee todos los datos decimales del per?odo con sus timestamps', async () => {
    await runInTenant(context.owner, context.tenantID, async (manager) => {
      const repo = manager.getRepository(PreBalanceData);
      const saved = await repo.save(
        repo.create({
          tenantID: context.tenantID,
          anio: 2026,
          storeID: null,
          capitalSocial: 12000000.5,
          remanenteIvaAnterior: 500.25,
          utilidadesAcumuladas: -100.5,
          clientes: 1500.5,
          proveedores: 450.75,
          honorariosAdicionales: 10.25,
          reservas: 5.5,
        }),
      );
      const row = await repo.findOneByOrFail({ id: saved.id });
      expect(row).toMatchObject({
        capitalSocial: 12000000.5,
        remanenteIvaAnterior: 500.25,
        utilidadesAcumuladas: -100.5,
        clientes: 1500.5,
        proveedores: 450.75,
        honorariosAdicionales: 10.25,
        reservas: 5.5,
      });
      expect(row.createdAt).toBeInstanceOf(Date);
      expect(row.updatedAt).toBeInstanceOf(Date);
      row.clientes = 2000.75;
      await repo.save(row);
      expect((await repo.findOneByOrFail({ id: saved.id })).clientes).toBe(
        2000.75,
      );
    });
  });

  it('persiste activos con 255 caracteres y costo decimal sin perder precisi?n', async () => {
    await runInTenant(context.owner, context.tenantID, async (manager) => {
      const repo = manager.getRepository(FixedAsset);
      const descripcion = 'x'.repeat(255);
      const saved = await repo.save(
        repo.create({
          tenantID: context.tenantID,
          storeID: randomUUID(),
          descripcion,
          valorOriginal: 100000.5,
          depAnual: 20.5,
        }),
      );
      const row = await repo.findOneByOrFail({ id: saved.id });
      expect(row).toMatchObject({
        descripcion,
        valorOriginal: 100000.5,
        depAnual: 20.5,
      });
      row.descripcion = 'y'.repeat(201);
      row.valorOriginal = 100001.25;
      await repo.save(row);
      expect(await repo.findOneByOrFail({ id: saved.id })).toMatchObject({
        descripcion: 'y'.repeat(201),
        valorOriginal: 100001.25,
      });
    });
  });
});
