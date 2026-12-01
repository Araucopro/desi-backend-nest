import { ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { MasterJwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { TenantContextService } from '../../multitenant/tenant-context.service';
import {
  ACCOUNTING_ADMIN_ABILITY,
  ACCOUNTING_STORE_ABILITY,
  ACCOUNTING_USER,
} from '../../test/accounting.fixtures';
import {
  accountingStoreIDs,
  accountingTenantID,
} from './accounting-access.helper';

describe('accounting access', () => {
  const tenantID = ACCOUNTING_USER.tenantId;
  const setup = (storeIDs: string[]) => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue(storeIDs.map((storeID) => ({ storeID }))),
    };
    const manager = {
      getRepository: jest
        .fn()
        .mockReturnValue({ createQueryBuilder: () => qb }),
    };
    return { manager: manager as unknown as EntityManager, qb };
  };

  it('rechaza un tenant del contexto distinto del token', () => {
    const context = {
      getTenantId: () => 'other-tenant',
    } as TenantContextService;
    expect(() => accountingTenantID(ACCOUNTING_USER, context)).toThrow(
      ForbiddenException,
    );
  });

  it('exige impersonación tenant para un token master', () => {
    const master: MasterJwtPayload = {
      type: 'master',
      masterUserId: 'master',
      role: 'SUPPORT',
      sessionVersion: 1,
    };
    expect(() => accountingTenantID(master)).toThrow(ForbiddenException);
    expect(
      accountingTenantID({ ...master, impersonatingTenantId: tenantID }),
    ).toBe(tenantID);
  });

  it('limita la lectura sin storeId a las asignaciones vigentes del usuario y tenant', async () => {
    const { manager, qb } = setup(['store-1', 'store-2', 'store-1']);
    await expect(
      accountingStoreIDs(
        manager,
        tenantID,
        ACCOUNTING_USER,
        ACCOUNTING_STORE_ABILITY,
      ),
    ).resolves.toEqual(['store-1', 'store-2']);
    expect(qb.where).toHaveBeenCalledWith('assignment.tenantID = :tenantID', {
      tenantID,
    });
    expect(qb.andWhere).toHaveBeenCalledWith('assignment.userID = :userID', {
      userID: ACCOUNTING_USER.userId,
    });
    expect(qb.andWhere).toHaveBeenCalledWith('assignment.effectiveTo IS NULL');
    expect(qb.andWhere).toHaveBeenCalledWith('assignment.removedAt IS NULL');
  });

  it('rechaza una tienda no asignada incluso si el usuario tiene permiso contable', async () => {
    const { manager } = setup(['store-1']);
    await expect(
      accountingStoreIDs(
        manager,
        tenantID,
        ACCOUNTING_USER,
        ACCOUNTING_STORE_ABILITY,
        'store-2',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('un usuario sin asignaciones obtiene un alcance vacío', async () => {
    const { manager } = setup([]);
    await expect(
      accountingStoreIDs(
        manager,
        tenantID,
        ACCOUNTING_USER,
        ACCOUNTING_STORE_ABILITY,
      ),
    ).resolves.toEqual([]);
  });

  it('solo el permiso explícito de bypass permite consultar todas las tiendas', async () => {
    const { manager } = setup([]);
    await expect(
      accountingStoreIDs(
        manager,
        tenantID,
        ACCOUNTING_USER,
        ACCOUNTING_ADMIN_ABILITY,
      ),
    ).resolves.toBeUndefined();
    expect(manager.getRepository).not.toHaveBeenCalled();
  });
});
