import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';
import { DteDocument } from '../dte/entities/dte-document.entity';
import { MultitenantModule } from '../multitenant/multitenant.module';
import { FinancialMovement } from '../financial-movements/entities/financial-movement.entity';
import { Sale } from '../sales/entities/sale.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { CashMovement } from '../cash-registers/entities/cash-movement.entity';
import { CashRegister } from '../cash-registers/entities/cash-register.entity';
import { CashRegisterSession } from '../cash-registers/entities/cash-register-session.entity';
import { StoreProduct } from '../relations/storeproduct/entities/storeproduct.entity';
import { Store } from '../stores/entities/store.entity';
import { TransactionRunnerService } from '../common/services/transaction-runner.service';
import { PreBalanceData } from './entities/pre-balance-data.entity';
import { FixedAsset } from './entities/fixed-asset.entity';

@Module({
  imports: [
    MultitenantModule,
    TypeOrmModule.forFeature([
      DteDocument,
      FinancialMovement,
      Sale,
      Expense,
      PreBalanceData,
      FixedAsset,
      Store,
      StoreProduct,
      CashRegisterSession,
      CashRegister,
      CashMovement,
    ]),
  ],
  providers: [ReportsService, TransactionRunnerService],
  controllers: [ReportsController],
  exports: [ReportsService],
})
export class ReportsModule {}
