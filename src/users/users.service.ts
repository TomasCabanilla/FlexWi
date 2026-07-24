import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleStatus, UserRole } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async updateClientProfile(
    userId: string,
    dto: { birthdate?: string; refLatitude?: number; refLongitude?: number },
  ) {
    // El ClientProfile se crea en el registro; acá se actualiza (upsert por robustez).
    const data = {
      birthdate: dto.birthdate ? new Date(dto.birthdate) : undefined,
      refLatitude: dto.refLatitude,
      refLongitude: dto.refLongitude,
    };
    // No devolvemos refLatitude/refLongitude (PII de ubicación): el cliente ya los envió y
    // re-emitirlos solo amplía la exposición a logs/proxies.
    const profile = await this.prisma.clientProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: { id: true, birthdate: true },
    });
    return profile;
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roleAssignments: { select: { role: true, status: true } } },
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    // No exponemos phone/dni (PII) en este endpoint de alta frecuencia (cada carga/refresh):
    // evita que terminen en logs/proxies/caches sin auditoría.
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      activeRole: user.activeRole,
      emailVerified: user.emailVerifiedAt !== null,
      status: user.status,
      roles: user.roleAssignments,
    };
  }

  /** Solicita un rol (PROFESSIONAL/OWNER) → queda PENDING para aprobación de admin. */
  async requestRole(userId: string, role: UserRole) {
    // Defensa en profundidad: ADMIN/CLIENT nunca se solicitan por este flujo (el DTO ya los
    // bloquea, pero el service no confía en el caller). ADMIN se provisiona fuera de la app.
    if (role === UserRole.ADMIN || role === UserRole.CLIENT) {
      throw new ForbiddenException('Ese rol no se puede solicitar');
    }

    const existing = await this.prisma.userRoleAssignment.findUnique({
      where: { userId_role: { userId, role } },
    });

    if (existing?.status === RoleStatus.APPROVED) {
      throw new ConflictException('Ya tenés ese rol aprobado');
    }
    if (existing?.status === RoleStatus.PENDING) {
      return { role, status: RoleStatus.PENDING };
    }

    const assignment = await this.prisma.userRoleAssignment.upsert({
      where: { userId_role: { userId, role } },
      create: { userId, role, status: RoleStatus.PENDING },
      update: { status: RoleStatus.PENDING, rejectionReason: null, approvedAt: null },
    });
    await this.audit.log({
      actorUserId: userId,
      action: 'ROLE_REQUESTED',
      entityType: 'UserRoleAssignment',
      entityId: assignment.id,
      after: { role, status: RoleStatus.PENDING },
    });
    return { role: assignment.role, status: assignment.status };
  }

  /** Cambia el rol activo entre los roles APROBADOS del usuario (nunca ADMIN). */
  async setActiveRole(userId: string, role: UserRole) {
    if (role === UserRole.ADMIN) {
      throw new ForbiddenException('No se puede activar el rol ADMIN');
    }
    const approved = await this.prisma.userRoleAssignment.findUnique({
      where: { userId_role: { userId, role } },
    });
    if (!approved || approved.status !== RoleStatus.APPROVED) {
      throw new ForbiddenException('No tenés ese rol aprobado');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { activeRole: role } });
    return { activeRole: role };
  }

  // -------- admin --------

  async approveRole(adminUserId: string, assignmentId: string) {
    const assignment = await this.prisma.userRoleAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) {
      throw new NotFoundException('Asignación no encontrada');
    }
    // ADMIN no se otorga vía la app (se provisiona fuera de banda), y nadie aprueba su propia
    // solicitud: cierra la escalada de privilegios a través del flujo de aprobación.
    if (assignment.role === UserRole.ADMIN) {
      throw new ForbiddenException('El rol ADMIN se provisiona fuera de la aplicación');
    }
    if (assignment.userId === adminUserId) {
      throw new ForbiddenException('No podés aprobar tu propia solicitud de rol');
    }
    if (assignment.status === RoleStatus.APPROVED) {
      return { id: assignment.id, status: RoleStatus.APPROVED };
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.userRoleAssignment.update({
        where: { id: assignmentId },
        data: { status: RoleStatus.APPROVED, approvedAt: new Date(), rejectionReason: null },
      });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'ROLE_APPROVED',
          entityType: 'UserRoleAssignment',
          entityId: assignmentId,
          before: { status: assignment.status },
          after: { status: RoleStatus.APPROVED },
        },
        tx,
      );
      return { id: updated.id, status: updated.status };
    });
  }

  async rejectRole(adminUserId: string, assignmentId: string, reason?: string) {
    const assignment = await this.prisma.userRoleAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) {
      throw new NotFoundException('Asignación no encontrada');
    }
    if (assignment.role === UserRole.CLIENT) {
      throw new BadRequestException('No se puede rechazar el rol CLIENT');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.userRoleAssignment.update({
        where: { id: assignmentId },
        data: { status: RoleStatus.REJECTED, rejectionReason: reason ?? null, approvedAt: null },
      });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'ROLE_REJECTED',
          entityType: 'UserRoleAssignment',
          entityId: assignmentId,
          before: { status: assignment.status },
          after: { status: RoleStatus.REJECTED },
        },
        tx,
      );
      return { id: updated.id, status: updated.status };
    });
  }
}
