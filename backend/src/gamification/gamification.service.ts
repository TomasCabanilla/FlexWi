import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientLevel, ClientProfile, Prisma, RewardType } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRewardDto, UpdateRewardDto } from './dto/gamification.dto';
import { isHigherLevel, levelForCompletedCount } from './gamification.constants';

interface GamiConfig {
  earnDivisorArs: number;
  pointValueArs: number;
  tierMultipliers: Record<ClientLevel, number>;
  tierThresholds: { SILVER: number; GOLD: number; PLATINUM: number };
  minEarnableTicketArs: number;
  maxEarningApptsPerDay: number;
  monthlyEarnCapPoints: number;
  noShowEarnBlockCount: number;
  pointsExpiryMonths: number;
  redemptionExpiryDays: number;
  breakagePct: number;
  maxGivebackRatio: number;
}

/**
 * Gamificación (Paso 7): puntos de fidelidad, niveles y canje de recompensas.
 *
 * Reglas duras (ver HANDOFF §Paso 7 / research):
 *  - Los puntos son un PASIVO: se acreditan SOLO en turnos COMPLETED (nunca antes), de forma
 *    IDEMPOTENTE (índice único parcial en DB: una sola PointsTransaction EARNED por turno).
 *  - El ledger PointsTransaction lleva balanceAfter → auditable + reconciliable.
 *  - El descuento al canjear se financia de la COMISIÓN de FlexWi, nunca del pago al pro; el
 *    movimiento real de dinero es Paso 5 (acá se reserva la RewardRedemption con vencimiento).
 *  - Anti-farming: ticket mínimo, self-dealing, tope diario/mensual, bloqueo por no-shows.
 */
@Injectable()
export class GamificationService {
  private readonly logger = new Logger(GamificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private get cfg(): GamiConfig {
    return this.config.get<GamiConfig>('gamification')!;
  }

  // ============================================================== ganar puntos

  /**
   * Acredita los puntos de un turno COMPLETED. Idempotente (el índice parcial garantiza una
   * sola acreditación por turno; una P2002 se trata como "ya acreditado"). Best-effort: nunca
   * lanza (el check-out no debe romperse), el sweep/reconcile son la red de seguridad.
   */
  async awardForAppointment(appointmentId: string): Promise<void> {
    const cfg = this.cfg;
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        status: true,
        clientId: true,
        totalAmount: true,
        client: { select: { userId: true, currentLevel: true, noShowCount: true } },
        professional: { select: { userId: true } },
      },
    });
    if (!appt || appt.status !== 'COMPLETED') {
      return;
    }
    // Self-dealing: el mismo usuario como cliente y profesional → no acredita.
    if (appt.client.userId === appt.professional.userId) {
      return;
    }
    const amount = Number(appt.totalAmount);
    if (!Number.isFinite(amount) || amount < cfg.minEarnableTicketArs) {
      return;
    }
    if (appt.client.noShowCount >= cfg.noShowEarnBlockCount) {
      return;
    }

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const [todayCount, monthAgg] = await Promise.all([
      this.prisma.pointsTransaction.count({
        where: {
          clientId: appt.clientId,
          reason: 'EARNED_APPOINTMENT',
          createdAt: { gte: startOfDay },
        },
      }),
      this.prisma.pointsTransaction.aggregate({
        where: {
          clientId: appt.clientId,
          reason: 'EARNED_APPOINTMENT',
          createdAt: { gte: startOfMonth },
        },
        _sum: { pointsDelta: true },
      }),
    ]);
    if (todayCount >= cfg.maxEarningApptsPerDay) {
      return;
    }
    const earnedThisMonth = monthAgg._sum.pointsDelta ?? 0;
    if (earnedThisMonth >= cfg.monthlyEarnCapPoints) {
      return;
    }

    const multiplier = cfg.tierMultipliers[appt.client.currentLevel] ?? 1;
    let points = Math.floor((amount / cfg.earnDivisorArs) * multiplier);
    points = Math.min(points, cfg.monthlyEarnCapPoints - earnedThisMonth);
    if (points <= 0) {
      return;
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        // Incremento primero (bloquea la fila) → balanceAfter exacto. Si el ledger viola el
        // índice parcial (ya acreditado), TODA la tx hace rollback (sin doble crédito).
        const updated = await tx.clientProfile.update({
          where: { id: appt.clientId },
          data: { pointsBalance: { increment: points } },
          select: { pointsBalance: true },
        });
        await tx.pointsTransaction.create({
          data: {
            clientId: appt.clientId,
            appointmentId,
            pointsDelta: points,
            reason: 'EARNED_APPOINTMENT',
            balanceAfter: updated.pointsBalance,
          },
        });
        const level = await this.recomputeLevel(tx, appt.clientId);
        await this.audit.log(
          {
            actorUserId: null,
            action: 'POINTS_EARNED',
            entityType: 'Appointment',
            entityId: appointmentId,
            after: { points, balanceAfter: updated.pointsBalance },
          },
          tx,
        );
        return { balanceAfter: updated.pointsBalance, level };
      });

      await this.notifications.notify({
        userId: appt.client.userId,
        type: 'GENERIC',
        title: 'Sumaste puntos',
        body: `Ganaste ${points} puntos. Tu saldo es ${result.balanceAfter}.`,
        relatedEntity: 'Appointment',
        relatedId: appointmentId,
      });
      if (result.level.leveledUp) {
        await this.notifications.notify({
          userId: appt.client.userId,
          type: 'GENERIC',
          title: '¡Subiste de nivel!',
          body: `Ahora sos nivel ${result.level.level}.`,
        });
      }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return; // ya acreditado (idempotente)
      }
      this.logger.error(`No se pudieron acreditar puntos de ${appointmentId}: ${e}`);
    }
  }

  /** Acredita los turnos COMPLETED de una reserva (lo llama metered al cerrar). Best-effort. */
  async awardForBooking(bookingId: string): Promise<void> {
    try {
      const appts = await this.prisma.appointment.findMany({
        where: { spaceBookingId: bookingId, status: 'COMPLETED' },
        select: { id: true },
      });
      for (const a of appts) {
        await this.awardForAppointment(a.id);
      }
    } catch (e) {
      this.logger.error(`awardForBooking ${bookingId} falló: ${e}`);
    }
  }

  /** Red de seguridad (job): turnos COMPLETED recientes sin puntos acreditados. */
  async awardSweep(): Promise<number> {
    const since = new Date(Date.now() - 7 * 86_400_000);
    const candidates = await this.prisma.appointment.findMany({
      where: {
        status: 'COMPLETED',
        updatedAt: { gte: since },
        pointsTx: { none: { reason: 'EARNED_APPOINTMENT' } },
      },
      select: { id: true },
      take: 200,
    });
    for (const a of candidates) {
      await this.awardForAppointment(a.id);
    }
    return candidates.length;
  }

  /**
   * Revierte los puntos ganados por un turno (hook de Paso 5: refund / reverso). Idempotente.
   * El balance puede quedar negativo si ya se gastaron (deuda real, íntegra en el ledger).
   */
  async clawbackForAppointment(appointmentId: string): Promise<void> {
    const earned = await this.prisma.pointsTransaction.findFirst({
      where: { appointmentId, reason: 'EARNED_APPOINTMENT' },
    });
    if (!earned) {
      return;
    }
    const already = await this.prisma.pointsTransaction.findFirst({
      where: { appointmentId, reason: 'ADJUSTMENT', pointsDelta: { lt: 0 } },
    });
    if (already) {
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.clientProfile.update({
        where: { id: earned.clientId },
        data: { pointsBalance: { decrement: earned.pointsDelta } },
        select: { pointsBalance: true },
      });
      await tx.pointsTransaction.create({
        data: {
          clientId: earned.clientId,
          appointmentId,
          pointsDelta: -earned.pointsDelta,
          reason: 'ADJUSTMENT',
          balanceAfter: updated.pointsBalance,
        },
      });
      await this.audit.log(
        {
          actorUserId: null,
          action: 'POINTS_CLAWBACK',
          entityType: 'Appointment',
          entityId: appointmentId,
          after: { reverted: earned.pointsDelta, balanceAfter: updated.pointsBalance },
        },
        tx,
      );
    });
  }

  // ============================================================== niveles

  /** Recalcula el nivel desde los turnos COMPLETED de los últimos 12 meses (dentro de la tx). */
  private async recomputeLevel(
    tx: Prisma.TransactionClient,
    clientId: string,
  ): Promise<{ level: ClientLevel; previous: ClientLevel; leveledUp: boolean }> {
    const since = new Date();
    since.setMonth(since.getMonth() - 12);
    const count = await tx.appointment.count({
      where: { clientId, status: 'COMPLETED', startDatetime: { gte: since } },
    });
    const level = levelForCompletedCount(count, this.cfg.tierThresholds);
    const client = await tx.clientProfile.findUnique({
      where: { id: clientId },
      select: { currentLevel: true },
    });
    const previous = client!.currentLevel;
    if (level !== previous) {
      await tx.clientProfile.update({ where: { id: clientId }, data: { currentLevel: level } });
    }
    return { level, previous, leveledUp: isHigherLevel(level, previous) };
  }

  // ============================================================== resumen / historial

  async summary(userId: string) {
    const client = await this.requireClient(userId);
    const since = new Date();
    since.setMonth(since.getMonth() - 12);
    const completed = await this.prisma.appointment.count({
      where: { clientId: client.id, status: 'COMPLETED', startDatetime: { gte: since } },
    });
    const th = this.cfg.tierThresholds;
    const nextThreshold =
      client.currentLevel === 'BRONZE'
        ? th.SILVER
        : client.currentLevel === 'SILVER'
          ? th.GOLD
          : client.currentLevel === 'GOLD'
            ? th.PLATINUM
            : null;
    return {
      pointsBalance: client.pointsBalance,
      level: client.currentLevel,
      availableSpins: client.availableSpins,
      completedLast12mo: completed,
      nextLevelAt: nextThreshold,
      toNextLevel: nextThreshold !== null ? Math.max(nextThreshold - completed, 0) : 0,
    };
  }

  async history(userId: string) {
    const client = await this.requireClient(userId);
    return this.prisma.pointsTransaction.findMany({
      where: { clientId: client.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  // ============================================================== recompensas

  listRewards() {
    return this.prisma.reward.findMany({
      where: { isActive: true },
      orderBy: { pointsCost: 'asc' },
    });
  }

  /** Canje: gasta puntos (CAS anti-overspend) y reserva la recompensa con vencimiento. */
  async redeem(userId: string, rewardId: string) {
    const client = await this.requireClient(userId);
    const reward = await this.prisma.reward.findUnique({ where: { id: rewardId } });
    if (!reward || !reward.isActive) {
      throw new NotFoundException('Recompensa no disponible');
    }
    const cost = reward.pointsCost;
    const expiresAt = new Date(Date.now() + this.cfg.redemptionExpiryDays * 86_400_000);

    const redemption = await this.prisma.$transaction(async (tx) => {
      // CAS: descuenta solo si alcanza el saldo (cierra el doble-canje concurrente).
      const dec = await tx.clientProfile.updateMany({
        where: { id: client.id, pointsBalance: { gte: cost } },
        data: { pointsBalance: { decrement: cost } },
      });
      if (dec.count !== 1) {
        return null;
      }
      const updated = await tx.clientProfile.findUnique({
        where: { id: client.id },
        select: { pointsBalance: true },
      });
      await tx.pointsTransaction.create({
        data: {
          clientId: client.id,
          pointsDelta: -cost,
          reason: 'REDEEMED',
          balanceAfter: updated!.pointsBalance,
        },
      });
      const created = await tx.rewardRedemption.create({
        data: { clientId: client.id, rewardId, pointsSpent: cost, expiresAt },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'REWARD_REDEEMED',
          entityType: 'RewardRedemption',
          entityId: created.id,
          after: { rewardId, pointsSpent: cost },
        },
        tx,
      );
      return created;
    });

    if (!redemption) {
      throw new BadRequestException('Saldo de puntos insuficiente');
    }
    // TODO Paso 5: aplicar el descuento al pago de un turno (financiado de la comisión, con
    // tope maxGivebackRatio) cuando el cliente use esta redención.
    await this.notifications.notify({
      userId,
      type: 'GENERIC',
      title: 'Recompensa canjeada',
      body: `Canjeaste "${reward.name}". Válida hasta ${expiresAt.toISOString().slice(0, 10)}.`,
      relatedEntity: 'RewardRedemption',
      relatedId: redemption.id,
    });
    return redemption;
  }

  async myRedemptions(userId: string) {
    const client = await this.requireClient(userId);
    return this.prisma.rewardRedemption.findMany({
      where: { clientId: client.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { reward: { select: { name: true, rewardType: true } } },
    });
  }

  // ------------------------------------------------------- admin: catálogo

  async createReward(dto: CreateRewardDto) {
    this.validateRewardShape(dto.rewardType, dto.discountPct, dto.value);
    return this.prisma.reward.create({
      data: {
        name: dto.name,
        pointsCost: dto.pointsCost,
        rewardType: dto.rewardType,
        discountPct: dto.discountPct,
        value: dto.value,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateReward(id: string, dto: UpdateRewardDto) {
    const existing = await this.prisma.reward.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Recompensa no encontrada');
    }
    const rewardType = dto.rewardType ?? existing.rewardType;
    const discountPct =
      dto.discountPct ?? (existing.discountPct ? Number(existing.discountPct) : undefined);
    const value = dto.value ?? (existing.value ? Number(existing.value) : undefined);
    this.validateRewardShape(rewardType, discountPct, value);
    return this.prisma.reward.update({
      where: { id },
      data: {
        name: dto.name,
        pointsCost: dto.pointsCost,
        rewardType: dto.rewardType,
        discountPct: dto.discountPct,
        value: dto.value,
        isActive: dto.isActive,
      },
    });
  }

  async deactivateReward(id: string) {
    const existing = await this.prisma.reward.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Recompensa no encontrada');
    }
    return this.prisma.reward.update({ where: { id }, data: { isActive: false } });
  }

  listAllRewards() {
    return this.prisma.reward.findMany({ orderBy: { pointsCost: 'asc' } });
  }

  /** Reporte de pasivo: puntos vivos × (1 − breakage) × valor del punto en ARS. */
  async liabilityReport() {
    const agg = await this.prisma.clientProfile.aggregate({ _sum: { pointsBalance: true } });
    const outstanding = agg._sum.pointsBalance ?? 0;
    const cfg = this.cfg;
    const liabilityArs = outstanding * (1 - cfg.breakagePct) * cfg.pointValueArs;
    return {
      outstandingPoints: outstanding,
      breakagePct: cfg.breakagePct,
      pointValueArs: cfg.pointValueArs,
      estimatedLiabilityArs: Number(liabilityArs.toFixed(2)),
    };
  }

  // ============================================================== jobs

  /** Vence el saldo de puntos por inactividad (acota el pasivo). CAS sobre el saldo exacto. */
  async expireStalePoints(): Promise<number> {
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - this.cfg.pointsExpiryMonths);
    const candidates = await this.prisma.clientProfile.findMany({
      where: { pointsBalance: { gt: 0 } },
      select: { id: true, pointsBalance: true },
      take: 500,
    });
    let expired = 0;
    for (const c of candidates) {
      const last = await this.prisma.pointsTransaction.findFirst({
        where: { clientId: c.id },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (!last || last.createdAt >= cutoff) {
        continue;
      }
      const applied = await this.prisma.$transaction(async (tx) => {
        // CAS sobre el saldo exacto: no pisa puntos ganados entre la lectura y la escritura.
        const zeroed = await tx.clientProfile.updateMany({
          where: { id: c.id, pointsBalance: c.pointsBalance },
          data: { pointsBalance: 0 },
        });
        if (zeroed.count !== 1) {
          return false;
        }
        await tx.pointsTransaction.create({
          data: {
            clientId: c.id,
            pointsDelta: -c.pointsBalance,
            reason: 'ADJUSTMENT',
            balanceAfter: 0,
          },
        });
        await this.audit.log(
          {
            actorUserId: null,
            action: 'POINTS_EXPIRED',
            entityType: 'ClientProfile',
            entityId: c.id,
            after: { expired: c.pointsBalance },
          },
          tx,
        );
        return true;
      });
      if (applied) {
        expired += 1;
      }
    }
    return expired;
  }

  /** Reconciliación nocturna: sum(pointsDelta) debe igualar pointsBalance. Loguea derivas. */
  async reconcileLedger(): Promise<{ checked: number; discrepancies: number }> {
    const clients = await this.prisma.clientProfile.findMany({
      where: { pointsTx: { some: {} } },
      select: { id: true, pointsBalance: true },
      take: 1000,
    });
    let discrepancies = 0;
    for (const c of clients) {
      const agg = await this.prisma.pointsTransaction.aggregate({
        where: { clientId: c.id },
        _sum: { pointsDelta: true },
      });
      const sum = agg._sum.pointsDelta ?? 0;
      if (sum !== c.pointsBalance) {
        discrepancies += 1;
        this.logger.error(
          `Deriva de ledger cliente ${c.id}: balance=${c.pointsBalance} sum(delta)=${sum}`,
        );
      }
    }
    return { checked: clients.length, discrepancies };
  }

  // ============================================================== internals

  private validateRewardShape(
    rewardType: RewardType,
    discountPct: number | undefined,
    value: number | undefined,
  ): void {
    // Un value (ARS) presente nunca puede ser 0/negativo (cap o monto sin sentido).
    if (value !== undefined && value <= 0) {
      throw new BadRequestException('value (ARS) debe ser > 0');
    }
    if (rewardType === RewardType.DISCOUNT_PCT) {
      if (discountPct === undefined || discountPct <= 0 || discountPct > 100) {
        throw new BadRequestException('DISCOUNT_PCT requiere discountPct entre 0 y 100');
      }
    }
    if (rewardType === RewardType.DISCOUNT_FIXED) {
      if (value === undefined || value <= 0) {
        throw new BadRequestException('DISCOUNT_FIXED requiere value (ARS) > 0');
      }
    }
  }

  private async requireClient(userId: string): Promise<ClientProfile> {
    const client = await this.prisma.clientProfile.findUnique({ where: { userId } });
    if (!client) {
      throw new ForbiddenException('No tenés perfil de cliente');
    }
    return client;
  }
}
