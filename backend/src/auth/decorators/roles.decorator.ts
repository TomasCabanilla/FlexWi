import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export const ROLES_KEY = 'requiredRoles';

/**
 * Exige que el usuario tenga un UserRoleAssignment APROBADO para alguno de estos roles.
 * Ej: @Roles(UserRole.PROFESSIONAL), @Roles(UserRole.ADMIN).
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
