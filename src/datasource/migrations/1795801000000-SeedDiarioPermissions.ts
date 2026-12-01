import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedDiarioPermissions1795801000000 implements MigrationInterface {
  name = 'SeedDiarioPermissions1795801000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Catálogo congelado: no importar las constantes de runtime.
    await queryRunner.query(`
      INSERT INTO "permissions" ("key", "subject", "action", "supportsOwnScope", "description")
      VALUES
        ('reports:diario:read', 'Diario', 'read', false, 'Ver el diario contable de las tiendas autorizadas'),
        ('expenses:approve', 'Expense', 'approve', false, 'Aprobar gastos de las tiendas autorizadas')
      ON CONFLICT ("key") DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("tenantID", "roleID", "permissionKey", "scope")
      SELECT r."tenantID", r."id", p."key", 'ALL'::"public"."role_permissions_scope_enum"
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r."systemKey" = 'TENANT_ADMIN'
        AND p."key" IN ('reports:diario:read', 'expenses:approve')
      ON CONFLICT ("tenantID", "roleID", "permissionKey") DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "role_permissions"
      WHERE "permissionKey" IN ('reports:diario:read', 'expenses:approve')`);
    await queryRunner.query(`DELETE FROM "permissions"
      WHERE "key" IN ('reports:diario:read', 'expenses:approve')`);
  }
}
