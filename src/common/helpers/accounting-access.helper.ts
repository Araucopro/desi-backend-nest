import { ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TenantAbility } from '../../auth/ability/ability.factory';
import {
  JwtPayload,
  MasterJwtPayload,
} from '../../auth/interfaces/jwt-payload.interface';
import { TenantContextService } from '../../multitenant/tenant-context.service';
import { UserStore } from '../../relations/userstores/entities/userstore.entity';

export function accountingTenantID(
  user: JwtPayload | MasterJwtPayload,
  tenantContext?: TenantContextService,
): string {
  const tokenTenantID =
    'impersonatingTenantId' in user
      ? user.impersonatingTenantId
      : 'tenantId' in user
        ? user.tenantId
        : undefined;
  const tenantID = tenantContext?.getTenantId() ?? tokenTenantID;
  if (!tenantID || tenantID !== tokenTenantID) {
    throw new ForbiddenException(
      'El contexto tenant no coincide con el usuario',
    );
  }
  return tenantID;
}

/** Se ejecuta con el mismo manager y contexto RLS que la operación contable. */
export async function accountingStoreIDs(
  manager: EntityManager,
  tenantID: string,
  user: JwtPayload | MasterJwtPayload,
  ability: TenantAbility,
  storeID?: string,
): Promise<string[] | undefined> {
  if (ability.can('stores:bypass-scope')) {
    return storeID ? [storeID] : undefined;
  }

  const userID = 'userId' in user ? user.userId || user.id : undefined;
  if (!userID) throw new ForbiddenException('Usuario sin alcance de tiendas');

  const assignments = await manager
    .getRepository(UserStore)
    .createQueryBuilder('assignment')
    .select('assignment.storeID', 'storeID')
    .where('assignment.tenantID = :tenantID', { tenantID })
    .andWhere('assignment.userID = :userID', { userID })
    .andWhere('assignment.effectiveTo IS NULL')
    .andWhere('assignment.removedAt IS NULL')
    .getRawMany<{ storeID: string }>();
  const storeIDs = [...new Set(assignments.map((row) => row.storeID))];
  if (storeID && !storeIDs.includes(storeID)) {
    throw new ForbiddenException('El usuario no tiene asignada esta tienda');
  }
  return storeID ? [storeID] : storeIDs;
}
