import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExpenseApproved1795800000000 implements MigrationInterface {
  name = 'AddExpenseApproved1795800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "Expense" ADD COLUMN "approved" boolean NOT NULL DEFAULT false`,
    );
    // Los gastos registrados antes de existir la aprobación se consideran
    // aprobados: el Diario arranca limpio y solo los gastos nuevos quedan
    // pendientes de aprobación.
    await queryRunner.query(`UPDATE "Expense" SET "approved" = true`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "Expense" DROP COLUMN "approved"`);
  }
}
