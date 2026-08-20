import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogQueryDto, ListUsersQueryDto } from './dto/admin.dto';

const USERS_PAGE_DEFAULT = 30;
const USERS_PAGE_MAX = 100;
const AUDIT_PAGE_DEFAULT = 50;
const AUDIT_PAGE_MAX = 100;
const DISPUTES_MAX = 200;

/** Proyección de usuario para admin: SIN passwordHash ni dni (PII mínima). */
const USER_SAFE_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  status: true,
  activeRole: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  // id incluido: el admin lo necesita para aprobar/rechazar vía POST /users/role-assignments/:id/...
  roleAssignments: { select: { id: true, role: true, status: true } },
} satisfies Prisma.UserSelect;

/**
 * Panel de administración (Paso 8). Operaciones transversales que no viven en otros módulos:
 * gestión de usuarios (suspender/reactivar con kill de sesión), búsqueda de AuditLog y triage de
 * disputas. Las aprobaciones de rol/KYC, rewards y la resolución de disputas viven en sus módulos.
 * Todo gateado por @Roles(ADMIN). Acciones sensibles → AuditLog.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ----------------------------------------------------------- usuarios

  async listUsers(q: ListUsersQueryDto) {
    const take = Math.min(Math.max(q.limit ?? USERS_PAGE_DEFAULT, 1), USERS_PAGE_MAX);
    const where: Prisma.UserWhereInput = {};
    if (q.status) {
      where.status = q.status;
    }
    if (q.role) {
      where.roleAssignments = { some: { role: q.role, status: 'APPROVED' } };
    }
    if (q.q) {
      where.OR = [
        { email: { contains: q.q, mode: 'insensitive' } },
        { firstName: { contains: q.q, mode: 'insensitive' } },
        { lastName: { contains: q.q, mode: 'insensitive' } },
      ];
    }
    const items = await this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      select: USER_SAFE_SELECT,
    });
    const hasMore = items.length > take;
    return {
      items: hasMore ? items.slice(0, take) : items,
      nextCursor: hasMore ? items[take - 1].id : null,
    };
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SAFE_SELECT,
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    const [asClient, asPro, noShow] = await Promise.all([
      this.prisma.appointment.count({ where: { client: { userId: id } } }),
      this.prisma.appointment.count({ where: { professional: { userId: id } } }),
      this.prisma.clientProfile.findUnique({
        where: { userId: id },
        select: { noShowCount: true, pointsBalance: true, currentLevel: true },
      }),
    ]);
    return {
      ...user,
      stats: {
        appointmentsAsClient: asClient,
        appointmentsAsProfessional: asPro,
        noShowCount: noShow?.noShowCount ?? 0,
        pointsBalance: noShow?.pointsBalance ?? 0,
        level: noShow?.currentLevel ?? null,
      },
    };
  }

  /** Suspende una cuenta: status SUSPENDED + bump de tokenVersion (mata access tokens vigentes). */
  async suspendUser(adminUserId: string, id: string, reason: string) {
    if (id === adminUserId) {
      throw new ForbiddenException('No podés suspenderte a vos mismo');
    }
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, status: true, roleAssignments: { select: { role: true, status: true } } },
    });
    if (!target) {
      throw new NotFoundException('Usuario no encontrado');
    }
    // No se suspende a otro ADMIN (evita guerras de admin / lockouts entre pares).
    const isAdmin = target.roleAssignments.some(
      (r) => r.role === 'ADMIN' && r.status === 'APPROVED',
    );
    if (isAdmin) {
      throw new ForbiddenException('No se puede suspender a un administrador');
    }
    if (target.status === 'SUSPENDED') {
      throw new BadRequestException('La cuenta ya está suspendida');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        // El bump de tokenVersion invalida los access JWT vigentes al instante (el strategy lo
        // chequea en DB); el refresh también queda bloqueado por status SUSPENDED en auth.service.
        data: { status: 'SUSPENDED', tokenVersion: { increment: 1 } },
      });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'USER_SUSPENDED',
          entityType: 'User',
          entityId: id,
          before: { status: target.status },
          after: { status: 'SUSPENDED', reason },
        },
        tx,
      );
    });
    return { id, status: 'SUSPENDED' };
  }

  async reactivateUser(adminUserId: string, id: string) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!target) {
      throw new NotFoundException('Usuario no encontrado');
    }
    if (target.status !== 'SUSPENDED') {
      throw new BadRequestException('La cuenta no está suspendida');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status: 'ACTIVE' } });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'USER_REACTIVATED',
          entityType: 'User',
          entityId: id,
          before: { status: 'SUSPENDED' },
          after: { status: 'ACTIVE' },
        },
        tx,
      );
    });
    return { id, status: 'ACTIVE' };
  }

  // ----------------------------------------------------------- audit log

  async listAuditLog(q: AuditLogQueryDto) {
    const take = Math.min(Math.max(q.limit ?? AUDIT_PAGE_DEFAULT, 1), AUDIT_PAGE_MAX);
    const where: Prisma.AuditLogWhereInput = {};
    if (q.entityType) where.entityType = q.entityType;
    if (q.entityId) where.entityId = q.entityId;
    if (q.actorUserId) where.actorUserId = q.actorUserId;
    if (q.action) where.action = q.action;
    if (q.from || q.to) {
      where.createdAt = {
        ...(q.from ? { gte: new Date(q.from) } : {}),
        ...(q.to ? { lte: new Date(q.to) } : {}),
      };
    }
    const items = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    return {
      items: hasMore ? items.slice(0, take) : items,
      nextCursor: hasMore ? items[take - 1].id : null,
    };
  }

  // ----------------------------------------------------------- disputas

  /** Disputas de alquiler abiertas (el dueño abre, el admin resuelve vía metered). */
  async listOpenDisputes() {
    return this.prisma.spaceBooking.findMany({
      where: { disputeStatus: 'OPEN' },
      orderBy: { startDatetime: 'asc' },
      take: DISPUTES_MAX,
      select: {
        id: true,
        startDatetime: true,
        endDatetime: true,
        bookedHours: true,
        actualHours: true,
        totalAmount: true,
        professionalId: true,
        space: { select: { name: true, venue: { select: { name: true, ownerId: true } } } },
      },
    });
  }
}
