import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DevicePlatform, NotificationType, Prisma, ReminderChannel } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PUSH_PROVIDER, PushPort } from './ports/push.port';

export interface NotifyInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  relatedEntity?: string;
  relatedId?: string;
  /** Payload extra para el push (FCM `data`); todo string. */
  data?: Record<string, string>;
}

const FEED_PAGE_DEFAULT = 30;
const FEED_PAGE_MAX = 100;
const REMINDER_DISPATCH_BATCH = 200;

/**
 * Centro de notificaciones (Paso 7). Dos canales por defecto:
 *  - **Feed in-app** (`Notification`): persistente, fuente de verdad de lo que ve el usuario.
 *  - **Push** (FCM): best-effort, fan-out a los DeviceToken activos del usuario.
 *
 * `notify()` es a prueba de fallos: nunca lanza. Las notificaciones son un side-effect del
 * flujo de negocio — un push o un insert que falla NO debe tumbar una transición de turno.
 * Por eso los callers la invocan SIEMPRE después de commitear su transacción.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    @Inject(PUSH_PROVIDER) private readonly push: PushPort,
  ) {}

  // ----------------------------------------------------------------- emitir

  /** Persiste el feed in-app y dispara el push. Best-effort: no propaga errores. */
  async notify(input: NotifyInput): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          relatedEntity: input.relatedEntity ?? null,
          relatedId: input.relatedId ?? null,
        },
      });
    } catch (e) {
      this.logger.error(
        `No se pudo persistir la notificación in-app (user ${input.userId}): ${(e as Error).message}`,
      );
    }
    await this.pushToUser(input);
  }

  private async pushToUser(input: NotifyInput): Promise<void> {
    try {
      const devices = await this.prisma.deviceToken.findMany({
        where: { userId: input.userId, isActive: true },
        select: { deviceToken: true },
      });
      if (!devices.length) {
        return;
      }
      const { invalidTokens } = await this.push.sendToTokens({
        tokens: devices.map((d) => d.deviceToken),
        title: input.title,
        body: input.body,
        data: {
          type: input.type,
          ...(input.relatedEntity ? { relatedEntity: input.relatedEntity } : {}),
          ...(input.relatedId ? { relatedId: input.relatedId } : {}),
          ...(input.data ?? {}),
        },
      });
      if (invalidTokens.length) {
        await this.prisma.deviceToken.updateMany({
          where: { userId: input.userId, deviceToken: { in: invalidTokens } },
          data: { isActive: false },
        });
      }
    } catch (e) {
      this.logger.error(`Push falló (user ${input.userId}): ${(e as Error).message}`);
    }
  }

  // -------------------------------------------------------------- feed in-app

  async list(userId: string, opts: { unread?: boolean; limit?: number; cursor?: string }) {
    const take = Math.min(Math.max(opts.limit ?? FEED_PAGE_DEFAULT, 1), FEED_PAGE_MAX);
    const where: Prisma.NotificationWhereInput = { userId };
    if (opts.unread) {
      where.isRead = false;
    }
    const items = await this.prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    return {
      items: hasMore ? items.slice(0, take) : items,
      nextCursor: hasMore ? items[take - 1].id : null,
    };
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, isRead: false } });
  }

  /** Marca una notificación como leída. Scope por userId: no se puede tocar la de otro. */
  async markRead(userId: string, id: string): Promise<{ id: string; isRead: true }> {
    const res = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    if (res.count === 0) {
      // No existe o no es tuya: 404 (no se filtra la existencia ajena).
      throw new NotFoundException('Notificación no encontrada');
    }
    return { id, isRead: true };
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const res = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: res.count };
  }

  // -------------------------------------------------------- device tokens FCM

  /**
   * Registra (o re-asigna) un token FCM. El token identifica un install de la app: es único
   * (constraint en DB), así que el upsert lo re-asigna al usuario actual y lo reactiva
   * (cubre logout→login de otro usuario en el mismo dispositivo).
   */
  async registerDevice(userId: string, deviceToken: string, platform: DevicePlatform) {
    const existing = await this.prisma.deviceToken.findUnique({
      where: { deviceToken },
      select: { userId: true },
    });
    const row = await this.prisma.deviceToken.upsert({
      where: { deviceToken },
      create: { userId, deviceToken, platform },
      update: { userId, platform, isActive: true },
    });
    // Reasignar un token a otro usuario es legítimo (logout→login en el mismo dispositivo) pero
    // también es el vector de un intento de hijack (efecto real: DoS del push del dueño previo,
    // no robo de datos — el push viaja al dispositivo dueño del token). Se AUDITA siempre. La
    // verificación criptográfica del dispositivo (Play Integrity / DeviceCheck) = hardening prod.
    if (existing && existing.userId !== userId) {
      await this.audit.log({
        actorUserId: userId,
        action: 'DEVICE_TOKEN_REASSIGNED',
        entityType: 'DeviceToken',
        entityId: row.id,
        before: { previousUserId: existing.userId },
        after: { newUserId: userId },
      });
    }
    return { id: row.id, platform: row.platform, isActive: row.isActive };
  }

  /** Baja lógica del token (no se borra: queda el historial). Scope por userId. */
  async unregisterDevice(userId: string, deviceToken: string): Promise<{ removed: number }> {
    const res = await this.prisma.deviceToken.updateMany({
      where: { userId, deviceToken, isActive: true },
      data: { isActive: false },
    });
    return { removed: res.count };
  }

  async listDevices(userId: string) {
    const rows = await this.prisma.deviceToken.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'desc' },
      select: { id: true, platform: true, createdAt: true },
    });
    return rows;
  }

  // --------------------------------------------------------------- reminders

  private get reminderOffsetsMin(): number[] {
    return this.config.get<number[]>('notifications.reminderOffsetsMin') ?? [1440, 120];
  }

  /**
   * Programa los recordatorios de un turno confirmado (PUSH). Crea filas `AppointmentReminder`
   * SCHEDULED para cada offset cuyo `remindAt` siga en el futuro. Idempotente por offset
   * (borra los SCHEDULED previos del turno antes de re-crear, p. ej. si cambió la hora).
   */
  async scheduleAppointmentReminders(appointmentId: string, startDatetime: Date): Promise<void> {
    try {
      const now = Date.now();
      const remindAts = this.reminderOffsetsMin
        .map((min) => new Date(startDatetime.getTime() - min * 60_000))
        .filter((d) => d.getTime() > now);
      await this.prisma.$transaction([
        this.prisma.appointmentReminder.deleteMany({
          where: { appointmentId, status: 'SCHEDULED' },
        }),
        ...remindAts.map((remindAt) =>
          this.prisma.appointmentReminder.create({
            data: { appointmentId, remindAt, channel: ReminderChannel.PUSH },
          }),
        ),
      ]);
    } catch (e) {
      this.logger.error(`No se pudieron programar recordatorios de ${appointmentId}: ${e}`);
    }
  }

  /** Cancela los recordatorios pendientes de un turno (cancelación/no-show). */
  async cancelAppointmentReminders(appointmentId: string): Promise<void> {
    try {
      await this.prisma.appointmentReminder.updateMany({
        where: { appointmentId, status: 'SCHEDULED' },
        data: { status: 'FAILED' },
      });
    } catch {
      /* best-effort */
    }
  }

  /**
   * Despacha los recordatorios vencidos (lo llama el job). CAS por fila (updateMany WHERE
   * status='SCHEDULED') para no mandar dos veces el mismo. Solo dispara turnos vigentes
   * (CONFIRMED/IN_PROGRESS); si el turno se canceló, marca el reminder FAILED sin enviar.
   */
  async dispatchDueReminders(): Promise<{ sent: number; skipped: number }> {
    const now = new Date();
    const due = await this.prisma.appointmentReminder.findMany({
      where: { status: 'SCHEDULED', remindAt: { lte: now } },
      take: REMINDER_DISPATCH_BATCH,
      include: {
        appointment: {
          select: {
            id: true,
            status: true,
            startDatetime: true,
            client: { select: { userId: true } },
          },
        },
      },
    });

    let sent = 0;
    let skipped = 0;
    for (const reminder of due) {
      // CAS: tomo la fila sólo si sigue SCHEDULED (evita doble despacho job-vs-job).
      const claimed = await this.prisma.appointmentReminder.updateMany({
        where: { id: reminder.id, status: 'SCHEDULED' },
        data: { status: 'SENT' },
      });
      if (claimed.count !== 1) {
        continue;
      }
      const appt = reminder.appointment;
      const active = appt.status === 'CONFIRMED' || appt.status === 'IN_PROGRESS';
      if (!active) {
        await this.prisma.appointmentReminder.updateMany({
          where: { id: reminder.id },
          data: { status: 'FAILED' },
        });
        skipped += 1;
        continue;
      }
      await this.notify({
        userId: appt.client.userId,
        type: NotificationType.REMINDER,
        title: 'Recordatorio de turno',
        body: `Tenés un turno el ${appt.startDatetime.toISOString()}`,
        relatedEntity: 'Appointment',
        relatedId: appt.id,
      });
      sent += 1;
    }
    return { sent, skipped };
  }
}
