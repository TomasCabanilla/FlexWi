import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Guard global de autorización por rol. Si la ruta no declara @Roles, no hace nada.
 * Si los declara, verifica EN DB que el usuario tenga un UserRoleAssignment APPROVED para
 * alguno (así una aprobación/revocación de admin tiene efecto inmediato, sin esperar al
 * refresh del token). Corre después del JwtAuthGuard (ya hay req.user).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (!user) {
      throw new ForbiddenException('No autenticado');
    }

    const approved = await this.prisma.userRoleAssignment.count({
      where: { userId: user.userId, role: { in: required }, status: 'APPROVED' },
    });
    if (approved === 0) {
      throw new ForbiddenException('No tenés el rol requerido para este recurso');
    }
    return true;
  }
}
