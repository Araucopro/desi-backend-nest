import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStoreMarkupImpuestosReservas1795806000000 implements MigrationInterface {
  name = 'AddStoreMarkupImpuestosReservas1795806000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Configuración → Mark-up, Impuestos & Reservas por tienda. Todas las
    // columnas son nullable: NULL = sin valor guardado y rigen los
    // defaults en código (store-pricing-tax-config.ts): mark-up general
    // 2,200x, mayorista 1,200x/1,999x preset supermercado, régimen
    // pro_pyme_general y tasa de Primera Categoría sugerida por
    // régimen/calendario. La tasa PPM ya existe (AddStorePpmRate).
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "markupGeneral" decimal(6,3)`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "markupMayoristaMin" decimal(6,3)`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "markupMayoristaMax" decimal(6,3)`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "markupMayoristaPreset" varchar(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "taxRegime" varchar(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "primeraCategoriaRate" decimal(5,2)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "Store" DROP COLUMN "primeraCategoriaRate"`,
    );
    await queryRunner.query(`ALTER TABLE "Store" DROP COLUMN "taxRegime"`);
    await queryRunner.query(
      `ALTER TABLE "Store" DROP COLUMN "markupMayoristaPreset"`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" DROP COLUMN "markupMayoristaMax"`,
    );
    await queryRunner.query(
      `ALTER TABLE "Store" DROP COLUMN "markupMayoristaMin"`,
    );
    await queryRunner.query(`ALTER TABLE "Store" DROP COLUMN "markupGeneral"`);
  }
}
