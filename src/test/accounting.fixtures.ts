import { TenantAbility } from '../auth/ability/ability.factory';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { PermissionScope } from '../roles/entities/role-permission.entity';
import { UserRole } from '../users/entities/user.entity';

export const ACCOUNTING_USER: JwtPayload = {
  type: 'tenant',
  userId: '22222222-2222-4222-8222-222222222222',
  id: '22222222-2222-4222-8222-222222222222',
  tenantId: '11111111-1111-4111-8111-111111111111',
  email: 'accounting@test.local',
  sessionVersion: 1,
  role: UserRole.ADMIN,
};

export const ACCOUNTING_STORE_ABILITY = new TenantAbility([
  { permission: 'reports:diario:read', scope: PermissionScope.ALL },
  { permission: 'expenses:approve', scope: PermissionScope.ALL },
]);

export const ACCOUNTING_ADMIN_ABILITY = new TenantAbility([
  { permission: 'reports:diario:read', scope: PermissionScope.ALL },
  { permission: 'expenses:approve', scope: PermissionScope.ALL },
  { permission: 'stores:bypass-scope', scope: PermissionScope.ALL },
]);
