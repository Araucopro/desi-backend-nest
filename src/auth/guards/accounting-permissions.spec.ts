import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AbilityFactory, TenantAbility } from '../ability/ability.factory';
import { ReportsController } from '../../reports/reports.controller';
import { ExpensesController } from '../../expenses/expenses.controller';
import { PermissionsGuard } from './permissions.guard';
import {
  ACCOUNTING_ADMIN_ABILITY,
  ACCOUNTING_USER,
} from '../../test/accounting.fixtures';

describe('permisos de las rutas contables', () => {
  it.each([
    [ReportsController, ReportsController.prototype.diario],
    [ExpensesController, ExpensesController.prototype.approve],
  ])(
    'rechaza usuarios sin permiso y permite al administrador (%p)',
    async (controller, handler) => {
      const request = { user: ACCOUNTING_USER };
      const context = {
        getHandler: () => handler,
        getClass: () => controller,
        switchToHttp: () => ({ getRequest: () => request }),
      } as unknown as ExecutionContext;
      const factory = {
        createFor: jest.fn().mockResolvedValue(new TenantAbility([])),
      };
      const guard = new PermissionsGuard(
        new Reflector(),
        factory as unknown as AbilityFactory,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        ForbiddenException,
      );
      factory.createFor.mockResolvedValue(ACCOUNTING_ADMIN_ABILITY);
      await expect(guard.canActivate(context)).resolves.toBe(true);
    },
  );
});
