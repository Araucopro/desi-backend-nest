import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStorePpmRate1795802000000 implements MigrationInterface {
  name = 'AddStorePpmRate1795802000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Tasa PPM (%) de la tienda, editable en Configuración (sección
    // "Mark-up, Impuestos & Reservas"). Sin valor guardado (NULL), el
    // Pre-Balance usa el default 1,0% (decisión de Miguel 2026-12-03).
    await queryRunner.query(
      `ALTER TABLE "Store" ADD COLUMN "ppmRate" decimal(5,2)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "Store" DROP COLUMN "ppmRate"`);
  }
}
