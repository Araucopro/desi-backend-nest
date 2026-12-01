import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { ExpensesService } from '../../expenses/expenses.service';
import { Expense, ExpenseType } from '../../expenses/entities/expense.entity';
import { FinancialMovementsService } from '../../financial-movements/financial-movements.service';
import { FinancialMovement } from '../../financial-movements/entities/financial-movement.entity';
import { DteDocument } from '../../dte/entities/dte-document.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { TenantContextService } from '../../multitenant/tenant-context.service';
import { ReportsService } from '../../reports/reports.service';
import { SeedDiarioPermissions1795801000000 } from '../../datasource/migrations/1795801000000-SeedDiarioPermissions';
import {
  ACCOUNTING_ADMIN_ABILITY,
  ACCOUNTING_STORE_ABILITY,
  ACCOUNTING_USER,
} from '../accounting.fixtures';
import {
  prepareTestDatabase,
  seedStore,
  seedUserWithStore,
  teardownTestDatabase,
  TestDatabase,
} from './database.util';

describe('Diario contable (PostgreSQL)', () => {
  let context: TestDatabase;
  let tenantContext: TenantContextService;
  let expenses: ExpensesService;
  let reports: ReportsService;
  let ledger: FinancialMovementsService;
  let storeID: string;
  let unassignedStoreID: string;
  let foreignStoreID: string;
  let userID: string;
  const foreignTenantID = randomUUID();
  const runtimeRole = `diario_test_${randomUUID().replace(/-/g, '')}`;
  let useRuntimeRole = false;
  let runtimeRoleCreated = false;

  const user = () => ({
    ...ACCOUNTING_USER,
    userId: userID,
    id: userID,
    tenantId: context.tenantID,
  });
  const asTenant = <T>(tenantID: string, callback: () => Promise<T>) =>
    tenantContext.run({ tenantId: tenantID, impersonating: false }, callback);
  const createExpense = (tenantID: string, targetStoreID: string) =>
    asTenant(tenantID, () =>
      expenses.create({
        name: 'Gasto de prueba',
        storeID: targetStoreID,
        deductibleDate: '2026-11-05T12:00:00Z',
        type: ExpenseType.ADMINISTRATIVE,
        netAmount: 100,
        taxAmount: 19,
        taxCredit: true,
        acceptedForTax: true,
      }),
    );

  beforeAll(async () => {
    context = await prepareTestDatabase();
    tenantContext = new TenantContextService(context.owner);
    const transaction = tenantContext.transaction.bind(tenantContext);
    jest
      .spyOn(tenantContext, 'transaction')
      .mockImplementation(
        <T>(callback: (manager: EntityManager) => Promise<T>) =>
          transaction(async (manager) => {
            if (useRuntimeRole)
              await manager.query(`SET LOCAL ROLE "${runtimeRole}"`);
            return callback(manager);
          }),
      );
    ledger = new FinancialMovementsService();
    expenses = new ExpensesService(
      context.owner.getRepository(Expense),
      ledger,
      tenantContext,
    );
    reports = new ReportsService(
      context.owner.getRepository(DteDocument),
      context.owner.getRepository(FinancialMovement),
      context.owner.getRepository(Sale),
      context.owner.getRepository(Expense),
      tenantContext,
    );
    storeID = await seedStore(context);
    unassignedStoreID = await seedStore(context);
    foreignStoreID = await seedStore({ ...context, tenantID: foreignTenantID });
    userID = await seedUserWithStore(context, { storeID });
  });

  afterAll(async () => {
    if (!context) return;
    if (runtimeRoleCreated) {
      await context.owner.query(`DROP OWNED BY "${runtimeRole}"`);
      await context.owner.query(`DROP ROLE "${runtimeRole}"`);
    }
    await teardownTestDatabase(context);
  });

  it('aísla lecturas y aprobaciones entre tenants con RLS desactivado', async () => {
    const foreign = await createExpense(foreignTenantID, foreignStoreID);
    const own = await createExpense(context.tenantID, storeID);
    const report = await asTenant(context.tenantID, () =>
      reports.getDiario({ mes: '2026-11' }, user(), ACCOUNTING_ADMIN_ABILITY),
    );
    expect(
      report.movimientos.some((movement) => movement.gastoId === own.id),
    ).toBe(true);
    expect(
      report.movimientos.some((movement) => movement.gastoId === foreign.id),
    ).toBe(false);
    await expect(
      asTenant(context.tenantID, () =>
        expenses.approve(foreign.id, user(), ACCOUNTING_ADMIN_ABILITY),
      ),
    ).rejects.toThrow(NotFoundException);
    expect(
      (
        await context.owner
          .getRepository(Expense)
          .findOneByOrFail({ id: foreign.id })
      ).approved,
    ).toBe(false);
  });

  it('limita el diario y la aprobación a tiendas asignadas sin bypass', async () => {
    const other = await createExpense(context.tenantID, unassignedStoreID);
    const report = await asTenant(context.tenantID, () =>
      reports.getDiario({ mes: '2026-11' }, user(), ACCOUNTING_STORE_ABILITY),
    );
    expect(report.movimientos.length).toBeGreaterThan(0);
    expect(
      report.movimientos.some((movement) => movement.gastoId === other.id),
    ).toBe(false);
    await expect(
      asTenant(context.tenantID, () =>
        reports.getDiario(
          { mes: '2026-11', storeId: unassignedStoreID },
          user(),
          ACCOUNTING_STORE_ABILITY,
        ),
      ),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      asTenant(context.tenantID, () =>
        expenses.approve(other.id, user(), ACCOUNTING_STORE_ABILITY),
      ),
    ).rejects.toThrow(ForbiddenException);
    await context.owner.query(
      'UPDATE "UserStore" SET "removedAt" = now() WHERE "userID" = $1',
      [userID],
    );
    try {
      const empty = await asTenant(context.tenantID, () =>
        reports.getDiario({ mes: '2026-11' }, user(), ACCOUNTING_STORE_ABILITY),
      );
      expect(empty.movimientos).toEqual([]);
      expect(empty.totales.neto).toBe(0);
    } finally {
      await context.owner.query(
        'UPDATE "UserStore" SET "removedAt" = NULL WHERE "userID" = $1',
        [userID],
      );
    }
  });

  it('conserva los montos y el ledger al aprobar durante una edición concurrente', async () => {
    const expense = await createExpense(context.tenantID, storeID);
    let signalWritten!: () => void;
    let resumeUpdate!: () => void;
    const written = new Promise<void>((resolve) => {
      signalWritten = resolve;
    });
    const resume = new Promise<void>((resolve) => {
      resumeUpdate = resolve;
    });
    const recordExpense = ledger.recordExpense.bind(ledger);
    const spy = jest
      .spyOn(ledger, 'recordExpense')
      .mockImplementation(async (manager, saved) => {
        await recordExpense(manager, saved);
        signalWritten();
        await resume;
      });
    const updating = asTenant(context.tenantID, () =>
      expenses.update(expense.id, { netAmount: 200 }),
    );
    await written;
    const approving = asTenant(context.tenantID, () =>
      expenses.approve(expense.id, user(), ACCOUNTING_ADMIN_ABILITY),
    );
    try {
      let blocked = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        const waiting: Array<{ waiting: boolean }> = await context.owner.query(`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query ILIKE '%Expense%') AS waiting`);
        if (waiting[0].waiting) {
          blocked = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(blocked).toBe(true);
    } finally {
      resumeUpdate();
      await Promise.all([updating, approving]);
      spy.mockRestore();
    }
    const saved = await context.owner
      .getRepository(Expense)
      .findOneByOrFail({ id: expense.id });
    const movement = await context.owner
      .getRepository(FinancialMovement)
      .findOneByOrFail({ sourceID: expense.id });
    expect(saved.approved).toBe(true);
    expect(saved.netAmount).toBe(200);
    expect(saved.amount).toBe(219);
    expect(movement.amount).toBe(200);
    expect(movement.taxAmount).toBe(19);
  });

  it('la migración asigna los nuevos permisos solo a TENANT_ADMIN', async () => {
    const adminRoleID = randomUUID();
    await context.owner.query(
      `INSERT INTO "roles" ("id", "tenantID", "name", "systemKey", "isSystem") VALUES ($1, $2, 'admin', 'TENANT_ADMIN', true)`,
      [adminRoleID, context.tenantID],
    );
    const runner = context.owner.createQueryRunner();
    try {
      const migration = new SeedDiarioPermissions1795801000000();
      await migration.up(runner);
      await migration.up(runner);
      const rows = (await runner.query(
        `SELECT "roleID", "permissionKey" FROM "role_permissions" WHERE "permissionKey" IN ('reports:diario:read', 'expenses:approve')`,
      )) as Array<{ roleID: string; permissionKey: string }>;
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.roleID === adminRoleID)).toBe(true);
    } finally {
      await runner.release();
    }
  });

  it('funciona con FORCE RLS y un rol sin BYPASSRLS en la misma transacción', async () => {
    const own = await createExpense(context.tenantID, storeID);
    await context.owner.query(
      `CREATE ROLE "${runtimeRole}" NOLOGIN NOBYPASSRLS`,
    );
    runtimeRoleCreated = true;
    await context.owner.query(
      `GRANT USAGE ON SCHEMA public TO "${runtimeRole}"`,
    );
    await context.owner.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${runtimeRole}"`,
    );
    for (const table of [
      'Store',
      'UserStore',
      'Expense',
      'FinancialMovement',
    ]) {
      await context.owner.query(
        `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`,
      );
      await context.owner.query(
        `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`,
      );
      await context.owner
        .query(`CREATE POLICY diario_tenant_isolation ON "${table}"
        USING ("tenantID" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
        WITH CHECK ("tenantID" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)`);
    }
    useRuntimeRole = true;
    const approved = await asTenant(context.tenantID, () =>
      expenses.approve(own.id, user(), ACCOUNTING_STORE_ABILITY),
    );
    expect(approved.approved).toBe(true);
    const report = await asTenant(context.tenantID, () =>
      reports.getDiario({ mes: '2026-11' }, user(), ACCOUNTING_STORE_ABILITY),
    );
    expect(
      report.movimientos.find((movement) => movement.gastoId === own.id)
        ?.gastoAprobado,
    ).toBe(true);
    const visibleTenantIDs = await asTenant(context.tenantID, () =>
      tenantContext.transaction((manager) =>
        manager.getRepository(Expense).find(),
      ),
    );
    expect(
      visibleTenantIDs.every(
        (expense) => expense.tenantID === context.tenantID,
      ),
    ).toBe(true);
  });
});
