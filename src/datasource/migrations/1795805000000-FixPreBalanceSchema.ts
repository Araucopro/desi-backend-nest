import { MigrationInterface, QueryRunner } from 'typeorm';

/** Repairs both fresh installations and databases with the original migration applied. */
export class FixPreBalanceSchema1795805000000 implements MigrationInterface {
  name = 'FixPreBalanceSchema1795805000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "PreBalanceData"
        ADD COLUMN "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        ADD COLUMN "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        ALTER COLUMN "capitalSocial" TYPE numeric(14,2),
        ALTER COLUMN "remanenteIvaAnterior" TYPE numeric(14,2),
        ALTER COLUMN "utilidadesAcumuladas" TYPE numeric(14,2),
        ALTER COLUMN "clientes" TYPE numeric(14,2),
        ALTER COLUMN "proveedores" TYPE numeric(14,2),
        ALTER COLUMN "honorariosAdicionales" TYPE numeric(14,2),
        ALTER COLUMN "reservas" TYPE numeric(14,2)
    `);
    await queryRunner.query(`
      ALTER TABLE "FixedAsset"
        ALTER COLUMN "descripcion" TYPE character varying(255),
        ALTER COLUMN "valorOriginal" TYPE numeric(14,2)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Never truncate descriptions or round financial values during a rollback.
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM "FixedAsset"
          WHERE length("descripcion") > 200 OR "valorOriginal" <> trunc("valorOriginal")
        ) OR EXISTS (
          SELECT 1 FROM "PreBalanceData"
          WHERE "capitalSocial" <> trunc("capitalSocial")
             OR "remanenteIvaAnterior" <> trunc("remanenteIvaAnterior")
             OR "utilidadesAcumuladas" <> trunc("utilidadesAcumuladas")
             OR "clientes" <> trunc("clientes")
             OR "proveedores" <> trunc("proveedores")
             OR "honorariosAdicionales" <> trunc("honorariosAdicionales")
             OR "reservas" <> trunc("reservas")
        ) THEN
          RAISE EXCEPTION 'Cannot revert Pre-Balance schema without losing descriptions or decimal amounts';
        END IF;
      END $$
    `);
    await queryRunner.query(`
      ALTER TABLE "FixedAsset"
        ALTER COLUMN "descripcion" TYPE character varying(200),
        ALTER COLUMN "valorOriginal" TYPE bigint
    `);
    await queryRunner.query(`
      ALTER TABLE "PreBalanceData"
        ALTER COLUMN "capitalSocial" TYPE bigint,
        ALTER COLUMN "remanenteIvaAnterior" TYPE bigint,
        ALTER COLUMN "utilidadesAcumuladas" TYPE bigint,
        ALTER COLUMN "clientes" TYPE bigint,
        ALTER COLUMN "proveedores" TYPE bigint,
        ALTER COLUMN "honorariosAdicionales" TYPE bigint,
        ALTER COLUMN "reservas" TYPE bigint,
        DROP COLUMN "updatedAt",
        DROP COLUMN "createdAt"
    `);
  }
}
