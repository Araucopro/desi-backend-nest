import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePreBalanceTables1795803000000 implements MigrationInterface {
  name = 'CreatePreBalanceTables1795803000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "PreBalanceData" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantID" uuid NOT NULL,
        "anio" integer NOT NULL,
        "storeID" uuid,
        "capitalSocial" bigint NOT NULL DEFAULT 12000000,
        "remanenteIvaAnterior" bigint NOT NULL DEFAULT 0,
        "utilidadesAcumuladas" bigint NOT NULL DEFAULT 0,
        "clientes" bigint NOT NULL DEFAULT 0,
        "proveedores" bigint NOT NULL DEFAULT 0,
        "honorariosAdicionales" bigint NOT NULL DEFAULT 0,
        "reservas" bigint NOT NULL DEFAULT 0,
        CONSTRAINT "PK_PreBalanceData" PRIMARY KEY ("id")
      )
    `);
    // Una fila por año y tienda; y una fila por año sin tienda (nivel tenant).
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_PreBalanceData_store"
      ON "PreBalanceData" ("tenantID", "anio", "storeID")
      WHERE "storeID" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_PreBalanceData_tenant"
      ON "PreBalanceData" ("tenantID", "anio")
      WHERE "storeID" IS NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "PreBalanceData" ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE "PreBalanceData" FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`
      CREATE POLICY "PreBalanceData_tenant_isolation"
      ON "PreBalanceData"
      USING ("tenantID" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("tenantID" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
    `);

    await queryRunner.query(`
      CREATE TABLE "FixedAsset" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantID" uuid NOT NULL,
        "storeID" uuid NOT NULL,
        "descripcion" character varying(200) NOT NULL,
        "valorOriginal" bigint NOT NULL,
        "depAnual" decimal(5, 2) NOT NULL,
        "vidaUtilMeses" integer,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_FixedAsset" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_FixedAsset_store"
      ON "FixedAsset" ("tenantID", "storeID")
    `);
    await queryRunner.query(
      `ALTER TABLE "FixedAsset" ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE "FixedAsset" FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`
      CREATE POLICY "FixedAsset_tenant_isolation"
      ON "FixedAsset"
      USING ("tenantID" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("tenantID" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP POLICY "FixedAsset_tenant_isolation" ON "FixedAsset"`,
    );
    await queryRunner.query(
      `ALTER TABLE "FixedAsset" NO FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE "FixedAsset" DISABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_FixedAsset_store"`);
    await queryRunner.query(`DROP TABLE "FixedAsset"`);

    await queryRunner.query(
      `DROP POLICY "PreBalanceData_tenant_isolation" ON "PreBalanceData"`,
    );
    await queryRunner.query(
      `ALTER TABLE "PreBalanceData" NO FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE "PreBalanceData" DISABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_PreBalanceData_tenant"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_PreBalanceData_store"`);
    await queryRunner.query(`DROP TABLE "PreBalanceData"`);
  }
}
