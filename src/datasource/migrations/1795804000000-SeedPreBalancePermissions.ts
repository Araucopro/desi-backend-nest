import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedPreBalancePermissions1795804000000 implements MigrationInterface {
  name = 'SeedPreBalancePermissions1795804000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Catálogo congelado: no importar las constantes de runtime.
    await queryRunner.query(`
      INSERT INTO "permissions" ("key", "subject", "action", "supportsOwnScope", "description")
      VALUES
        ('reports:prebalance:read', 'PreBalance', 'read', false, 'Ver el Pre-Balance anual de las tiendas autorizadas'),
        ('reports:prebalance:write', 'PreBalance', 'write', false, 'Guardar datos del período y activos fijos del Pre-Balance de las tiendas autorizadas')
      ON CONFLICT ("key") DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("tenantID", "roleID", "permissionKey", "scope")
      SELECT r."tenantID", r."id", p."key", 'ALL'::"public"."role_permissions_scope_enum"
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r."systemKey" = 'TENANT_ADMIN'
        AND p."key" IN ('reports:prebalance:read', 'reports:prebalance:write')
      ON CONFLICT ("tenantID", "roleID", "permissionKey") DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "role_permissions"
      WHERE "permissionKey" IN ('reports:prebalance:read', 'reports:prebalance:write')`);
    await queryRunner.query(`DELETE FROM "permissions"
      WHERE "key" IN ('reports:prebalance:read', 'reports:prebalance:write')`);
  }
}
