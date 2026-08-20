import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, ProfessionalTier, Transaction } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { AuditService } from '../common/audit/audit.service';
import { round2 } from '../common/money/money.util';
import { PrismaService } from '../prisma/prisma.service';

interface ProRewardsConfig {
  enabled: boolean;
  redemptionEnabled: boolean;
  maxGivebackRatio: number;
  grantRates: Record<ProfessionalTier, number>;
  tierApptThresholds: { SILVER: number; GOLD: number; PLATINUM: number };
  tierRatingThresholds: { SILVER: number; GOLD: number; PLATINUM: number };
  eligibilityMinRating: number;
  eligibilityMinReviews: number;
  creditExpiryDays: number;
  tierWindowDays: number;
  breakagePct: number;
  perRedemptionCapPct: number;
  minSubsidyAmount: string;
}

/**
 * Premios del PROFESIONAL (estilo Uber) — Fase 1: niveles + acuñación de créditos de alquiler +
 * display. NO baja la comisión y NO mueve plata todavía (la redención real es Fase 2). Ver
 * memory/flexwi-pro-rewards.md. RENTABLE POR CONSTRUCCIÓN: los créditos se acuñan de la comisión
 * que el pro ya generó, a `grantRate ≤ maxGivebackRatio` → la toma neta nunca baja de
 * (1-ratio)×comisión. Idempotente por `sourceTransactionId` (@unique).
 */
@Injectable()
export class ProRewardsService {
  private readonly logger = new Logger(ProRewardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private get cfg(): ProRewardsConfig {
    return this.config.get<ProRewardsConfig>('proRewards')!;
  }

  /**
   * Acuña créditos al CAPTURAR el pago de un servicio (lo llama payments tras captureAppointmentService).
   * Idempotente (índice único en sourceTransactionId). Suma siempre lifetimeCommissionGenerated;
   * acuña créditos solo si el pro es elegible (verificado + rating + reviews) y su tier tiene tasa > 0.
   */
  async accrueFromServiceCapture(tx: Transaction): Promise<void> {
    const cfg = this.cfg;
    if (!cfg.enabled) {
      return;
    }
    if (tx.type !== 'SERVICE_PAYMENT' || tx.status !== 'CAPTURED' || !tx.appointmentId) {
      return;
    }
    const appt = await this.prisma.appointment.findUnique({
      where: { id: tx.appointmentId },
      select: { professionalId: true },
    });
    if (!appt) {
      return;
    }
    const pro = await this.prisma.professionalProfile.findUnique({
      where: { id: appt.professionalId },
      select: {
        id: true,
        rewardTier: true,
        isVerified: true,
        averageRating: true,
        totalReviews: true,
      },
    });
    if (!pro) {
      return;
    }
    const commission = round2(tx.platformFeeAmount.toString());
    const eligible =
      pro.isVerified &&
      Number(pro.averageRating) >= cfg.eligibilityMinRating &&
      pro.totalReviews >= cfg.eligibilityMinReviews;
    const rate = cfg.grantRates[pro.rewardTier] ?? 0;
    const credits = eligible && rate > 0 ? round2(commission.mul(rate)) : round2(0);

    try {
      await this.prisma.$transaction(async (db) => {
        const updated = await db.professionalProfile.update({
          where: { id: pro.id },
          data: {
            lifetimeCommissionGenerated: { increment: commission.toFixed(2) },
            ...(credits.greaterThan(0)
              ? { rentalCreditBalance: { increment: credits.toFixed(2) } }
              : {}),
          },
          select: { rentalCreditBalance: true },
        });
        // Fila SIEMPRE (aunque acuñe 0): el @unique(sourceTransactionId) da idempotencia dura.
        // remainingAmount = saldo VIVO del lote (base del FIFO de redención, Fase 2).
        await db.rentalCreditLedger.create({
          data: {
            professionalId: pro.id,
            creditDelta: credits.toFixed(2),
            reason: 'ACCRUAL_COMMISSION',
            commissionBasis: commission.toFixed(2),
            balanceAfter: updated.rentalCreditBalance,
            sourceTransactionId: tx.id,
            remainingAmount: credits.toFixed(2),
            expiresAt: credits.greaterThan(0)
              ? new Date(Date.now() + cfg.creditExpiryDays * 86_400_000)
              : null,
          },
        });
        if (credits.greaterThan(0)) {
          await this.audit.log(
            {
              actorUserId: null,
              action: 'PRO_REWARD_ACCRUED',
              entityType: 'ProfessionalProfile',
              entityId: pro.id,
              after: { credits: credits.toFixed(2), tier: pro.rewardTier },
            },
            db,
          );
        }
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return; // ya acuñado (idempotente)
      }
      this.logger.error(`Acuñación de créditos falló para tx ${tx.id}: ${e}`);
      return;
    }
    await this.recomputeTier(pro.id).catch((e) =>
      this.logger.error(`recomputeTier falló para pro ${pro.id}: ${e}`),
    );
  }

  /**
   * Revierte la acuñación cuando la comisión que la respaldó se DEVUELVE (refund/chargeback), para
   * no dejar créditos sin respaldo (protege el invariante "rentable por construcción"). Lo llama
   * payments desde refund()/chargeback (best-effort, nunca bloquea el reembolso). Idempotente por
   * el marcador `clawedBackAt`. Si la acuñación ya venció (expiredAt) el crédito ya salió del
   * balance → no se re-descuenta. Corre aunque el feature esté apagado (revertir pasivo es seguro).
   * @param refundedGross monto reembolsado; si es parcial se prorratea, si se omite se revierte todo.
   * @param capturedGross bruto capturado original (denominador del prorrateo).
   */
  async clawbackFromServiceRefund(
    tx: Transaction,
    refundedGross?: string,
    capturedGross?: string,
  ): Promise<void> {
    if (tx.type !== 'SERVICE_PAYMENT') {
      return;
    }
    const accrual = await this.prisma.rentalCreditLedger.findFirst({
      where: {
        sourceTransactionId: tx.id,
        reason: 'ACCRUAL_COMMISSION',
        clawedBackAt: null,
        expiredAt: null, // si ya venció, el crédito ya salió del balance
      },
      select: {
        id: true,
        professionalId: true,
        creditDelta: true,
        commissionBasis: true,
        remainingAmount: true,
      },
    });
    if (!accrual) {
      return; // no hubo acuñación viva que revertir
    }
    // Fracción reembolsada (prorrateo para refunds parciales; default = total).
    const captured = round2(capturedGross ?? tx.grossAmount.toString());
    const refunded = refundedGross ? round2(refundedGross) : captured;
    const fraction =
      captured.greaterThan(0) ? Decimal.min(refunded.div(captured), new Decimal(1)) : new Decimal(1);
    const clawCredit = round2(round2(accrual.creditDelta.toString()).mul(fraction));
    const clawCommission = round2(round2(accrual.commissionBasis?.toString() ?? '0').mul(fraction));

    try {
      await this.prisma.$transaction(async (db) => {
        // Bloquear el lote (FOR UPDATE) → serializa contra una redención concurrente del mismo lote:
        // así el remanente vivo se lee AUTORITATIVAMENTE dentro de la tx (no un valor stale de afuera,
        // que sería check-then-write). Idempotente: si ya está clawbackeado, salimos.
        const locked = await db.$queryRaw<{ remainingAmount: string | null; clawedBackAt: Date | null }[]>(
          Prisma.sql`SELECT "remainingAmount", "clawedBackAt" FROM "RentalCreditLedger" WHERE id = ${accrual.id} FOR UPDATE`,
        );
        const row = locked[0];
        if (!row || row.clawedBackAt) {
          return; // ya revertido (idempotente) o no existe
        }
        // Solo el saldo VIVO ACTUAL del lote se clawbackea del balance: lo ya redimido en un alquiler
        // ya salió del balance → no doble-descontar.
        const live = round2(row.remainingAmount ?? '0');
        const pro = await db.professionalProfile.findUniqueOrThrow({
          where: { id: accrual.professionalId },
          select: { rentalCreditBalance: true, lifetimeCommissionGenerated: true },
        });
        const balNow = round2(pro.rentalCreditBalance.toString());
        const lifeNow = round2(pro.lifetimeCommissionGenerated.toString());
        // decCredit ≤ min(clawCredit, saldo vivo actual, balance) → nunca negativo, sin doble-descuento.
        const decCredit = Decimal.min(clawCredit, live, balNow);
        const decLife = clawCommission.greaterThan(lifeNow) ? lifeNow : clawCommission;
        const newRemaining = round2(live.sub(decCredit));
        // Reducir el remanente por lo clawbackeado. Marcar clawedBackAt SIEMPRE (idempotencia del
        // clawback), pero como reserve/expiry ahora filtran por remainingAmount>0 (NO por clawedBackAt),
        // un remanente parcial superviviente sigue vivo y redimible/vencible.
        await db.rentalCreditLedger.update({
          where: { id: accrual.id },
          data: { remainingAmount: newRemaining.toFixed(2), clawedBackAt: new Date() },
        });
        const updated = await db.professionalProfile.update({
          where: { id: accrual.professionalId },
          data: {
            rentalCreditBalance: { decrement: decCredit.toFixed(2) },
            lifetimeCommissionGenerated: { decrement: decLife.toFixed(2) },
          },
          select: { rentalCreditBalance: true },
        });
        await db.rentalCreditLedger.create({
          data: {
            professionalId: accrual.professionalId,
            creditDelta: decCredit.negated().toFixed(2),
            reason: 'CLAWBACK',
            commissionBasis: decLife.toFixed(2),
            balanceAfter: updated.rentalCreditBalance,
            description: `Clawback por reembolso de ${tx.id}`,
          },
        });
        await this.audit.log(
          {
            actorUserId: null,
            action: 'PRO_REWARD_CLAWBACK',
            entityType: 'ProfessionalProfile',
            entityId: accrual.professionalId,
            after: { clawedCredit: decCredit.toFixed(2), clawedCommission: decLife.toFixed(2), tx: tx.id },
          },
          db,
        );
      });
    } catch (e) {
      this.logger.error(`Clawback de créditos falló para tx ${tx.id}: ${e}`);
    }
  }

  // ------------------------------------------------------- redención (Fase 2)

  /**
   * Reserva créditos para un subsidio de alquiler consumiéndolos FIFO (por `expiresAt` asc) de los
   * lotes vivos. Corre DENTRO de la $transaction del subsidio (recibe el `db`). Cada lote se
   * consume por CAS (`remainingAmount >= take`) → sin doble-gasto concurrente; el balance baja por
   * EXACTAMENTE lo consumido (invariante balance == Σ remainingAmount vivo). Escribe UNA fila
   * REDEEM_RENTAL con `sourceTransactionId = subsidyTxId` (@unique) = candado de idempotencia dura.
   * @returns lo efectivamente consumido (puede ser < subsidy por carrera; nunca más).
   */
  async reserveRentalCredits(
    professionalId: string,
    subsidy: Decimal,
    subsidyTxId: string,
    spaceBookingId: string,
    db: Prisma.TransactionClient,
  ): Promise<Decimal> {
    const now = new Date();
    const lots = await db.rentalCreditLedger.findMany({
      where: {
        professionalId,
        remainingAmount: { gt: 0 }, // el saldo vivo es la única fuente de verdad (incluye clawed-parciales)
        expiredAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], // no gastar lotes vencidos aún sin barrer
      },
      orderBy: [{ expiresAt: 'asc' }, { createdAt: 'asc' }], // FIFO: primero lo que antes vence
      select: { id: true, remainingAmount: true },
      take: 500,
    });
    let consumed = round2(0);
    let need = round2(subsidy);
    for (const lot of lots) {
      if (need.lessThanOrEqualTo(0)) {
        break;
      }
      const avail = round2(lot.remainingAmount?.toString() ?? '0');
      if (avail.lessThanOrEqualTo(0)) {
        continue;
      }
      const take = Decimal.min(avail, need);
      // CAS por-lote: solo consume si el remanente sigue ≥ take (evita doble-gasto concurrente).
      const dec = await db.rentalCreditLedger.updateMany({
        where: {
          id: lot.id,
          remainingAmount: { gte: take.toFixed(2) },
          expiredAt: null,
        },
        data: { remainingAmount: { decrement: take.toFixed(2) } },
      });
      if (dec.count === 1) {
        consumed = consumed.add(take);
        need = need.sub(take);
      }
    }
    if (consumed.lessThanOrEqualTo(0)) {
      return round2(0);
    }
    // Balance -= EXACTAMENTE lo consumido de los lotes (nunca reclampar por separado; FM-6).
    const balDec = await db.professionalProfile.updateMany({
      where: { id: professionalId, rentalCreditBalance: { gte: consumed.toFixed(2) } },
      data: { rentalCreditBalance: { decrement: consumed.toFixed(2) } },
    });
    if (balDec.count === 0) {
      // Invariante balance ≥ Σ remainingAmount roto → abortar toda la $transaction del subsidio.
      throw new Error(
        `reserveRentalCredits: balance < consumido (${consumed.toFixed(2)}) para pro ${professionalId}`,
      );
    }
    const pro = await db.professionalProfile.findUniqueOrThrow({
      where: { id: professionalId },
      select: { rentalCreditBalance: true },
    });
    await db.rentalCreditLedger.create({
      data: {
        professionalId,
        creditDelta: consumed.negated().toFixed(2),
        reason: 'REDEEM_RENTAL',
        balanceAfter: pro.rentalCreditBalance,
        sourceTransactionId: subsidyTxId, // @unique → un solo consumo por subsidio
        spaceBookingId,
        monthYear: now.toISOString().slice(0, 7),
      },
    });
    await this.audit.log(
      {
        actorUserId: null,
        action: 'RENTAL_SUBSIDY_RESERVED',
        entityType: 'ProfessionalProfile',
        entityId: professionalId,
        after: { consumed: consumed.toFixed(2), subsidyTx: subsidyTxId, spaceBookingId },
      },
      db,
    );
    return consumed;
  }

  /**
   * Restituye créditos cuando el payout del subsidio se rechaza/revierte (fail-closed). Corre DENTRO
   * de la $transaction del rollback, SOLO invocado por el ganador de la CAS PENDING→CANCELLED → una
   * vez. Re-incrementa el balance y crea un lote REDEEM_REVERSAL vivo (re-vence a `creditExpiryDays`).
   */
  async restoreRentalCredits(
    professionalId: string,
    amount: Decimal,
    subsidyTxId: string,
    spaceBookingId: string | null,
    db: Prisma.TransactionClient,
  ): Promise<void> {
    const inc = round2(amount);
    if (inc.lessThanOrEqualTo(0)) {
      return;
    }
    const pro = await db.professionalProfile.update({
      where: { id: professionalId },
      data: { rentalCreditBalance: { increment: inc.toFixed(2) } },
      select: { rentalCreditBalance: true },
    });
    await db.rentalCreditLedger.create({
      data: {
        professionalId,
        creditDelta: inc.toFixed(2),
        reason: 'REDEEM_REVERSAL',
        balanceAfter: pro.rentalCreditBalance,
        spaceBookingId,
        remainingAmount: inc.toFixed(2), // nuevo lote vivo, re-gastable
        expiresAt: new Date(Date.now() + this.cfg.creditExpiryDays * 86_400_000),
        description: `Restitución de subsidio ${subsidyTxId}`,
      },
    });
    await this.audit.log(
      {
        actorUserId: null,
        action: 'RENTAL_SUBSIDY_ROLLED_BACK',
        entityType: 'ProfessionalProfile',
        entityId: professionalId,
        after: { restored: inc.toFixed(2), subsidyTx: subsidyTxId },
      },
      db,
    );
  }

  /** Recalcula el nivel del pro por turnos completados (ventana 90d) + rating. */
  async recomputeTier(professionalId: string): Promise<ProfessionalTier> {
    const cfg = this.cfg;
    const since = new Date(Date.now() - cfg.tierWindowDays * 86_400_000);
    const [completed, pro] = await Promise.all([
      this.prisma.appointment.count({
        where: { professionalId, status: 'COMPLETED', startDatetime: { gte: since } },
      }),
      this.prisma.professionalProfile.findUnique({
        where: { id: professionalId },
        select: { averageRating: true, rewardTier: true },
      }),
    ]);
    if (!pro) {
      return 'BRONZE';
    }
    const rating = Number(pro.averageRating);
    let tier: ProfessionalTier = 'BRONZE';
    if (completed >= cfg.tierApptThresholds.PLATINUM && rating >= cfg.tierRatingThresholds.PLATINUM) {
      tier = 'PLATINUM';
    } else if (completed >= cfg.tierApptThresholds.GOLD && rating >= cfg.tierRatingThresholds.GOLD) {
      tier = 'GOLD';
    } else if (
      completed >= cfg.tierApptThresholds.SILVER &&
      rating >= cfg.tierRatingThresholds.SILVER
    ) {
      tier = 'SILVER';
    }
    await this.prisma.professionalProfile.update({
      where: { id: professionalId },
      data: { rewardTier: tier, tierEvaluatedAt: new Date() },
    });
    return tier;
  }

  /** Job: recomputa el nivel de TODOS los pros (paginado por cursor, sin tope silencioso). */
  async recomputeAllTiers(): Promise<number> {
    if (!this.cfg.enabled) {
      return 0;
    }
    let cursor: string | undefined;
    let total = 0;
    // Recorre en lotes hasta agotar (no dejar perfiles sin recomputar como haría un take fijo).
    for (;;) {
      const batch = await this.prisma.professionalProfile.findMany({
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) {
        break;
      }
      for (const p of batch) {
        await this.recomputeTier(p.id).catch((e) =>
          this.logger.error(`recomputeTier (batch) falló para pro ${p.id}: ${e}`),
        );
      }
      total += batch.length;
      cursor = batch[batch.length - 1].id;
    }
    return total;
  }

  /**
   * Job: vence LOTES vivos (ACCRUAL o REDEEM_REVERSAL) pasados de `expiresAt`. Opera sobre
   * `remainingAmount` (saldo VIVO), NO sobre creditDelta: un lote viejo parcialmente redimido vence
   * solo su remanente y no borra créditos frescos. Idempotente por el marcador `expiredAt` + CAS.
   * Escribe fila EXPIRE (-remanente) + baja el balance + audita (CLAUDE.md §4).
   */
  async expireStaleCredits(): Promise<{ processed: number; expired: string }> {
    if (!this.cfg.enabled) {
      return { processed: 0, expired: '0.00' };
    }
    const now = new Date();
    const stale = await this.prisma.rentalCreditLedger.findMany({
      where: {
        remainingAmount: { gt: 0 }, // solo lotes vivos (ACCRUAL / REDEEM_REVERSAL / clawed-parcial)
        expiredAt: null,
        expiresAt: { lt: now },
      },
      select: { id: true, professionalId: true, remainingAmount: true },
      take: 2000,
    });
    let total = round2(0);
    for (const row of stale) {
      const amount = round2(row.remainingAmount?.toString() ?? '0');
      if (amount.lessThanOrEqualTo(0)) {
        continue;
      }
      try {
        await this.prisma.$transaction(async (db) => {
          // CAS sobre remainingAmount: si el lote cambió (redención/clawback concurrente) → 0 → abortamos.
          const marked = await db.rentalCreditLedger.updateMany({
            where: {
              id: row.id,
              expiredAt: null,
              remainingAmount: amount.toFixed(2),
            },
            data: { expiredAt: now, remainingAmount: '0' },
          });
          if (marked.count === 0) {
            return; // otro proceso lo tomó o el remanente cambió (redención concurrente)
          }
          // No dejar el balance en negativo por descuadres previos.
          const pro = await db.professionalProfile.findUniqueOrThrow({
            where: { id: row.professionalId },
            select: { rentalCreditBalance: true },
          });
          const current = round2(pro.rentalCreditBalance.toString());
          const dec = amount.greaterThan(current) ? current : amount;
          const updated = await db.professionalProfile.update({
            where: { id: row.professionalId },
            data: { rentalCreditBalance: { decrement: dec.toFixed(2) } },
            select: { rentalCreditBalance: true },
          });
          await db.rentalCreditLedger.create({
            data: {
              professionalId: row.professionalId,
              creditDelta: dec.negated().toFixed(2),
              reason: 'EXPIRE',
              balanceAfter: updated.rentalCreditBalance,
              description: `Vencimiento de crédito ${row.id}`,
            },
          });
          // Auditar la baja de saldo (CLAUDE.md §4; espeja POINTS_EXPIRED de gamificación).
          await this.audit.log(
            {
              actorUserId: null,
              action: 'PRO_REWARD_EXPIRED',
              entityType: 'ProfessionalProfile',
              entityId: row.professionalId,
              after: { expired: dec.toFixed(2), ledgerId: row.id },
            },
            db,
          );
          total = total.add(dec);
        });
      } catch (e) {
        this.logger.error(`Vencimiento de crédito ${row.id} falló: ${e}`);
      }
    }
    return { processed: stale.length, expired: total.toFixed(2) };
  }

  // ------------------------------------------------------------- pro-facing

  async summary(userId: string) {
    const pro = await this.requirePro(userId);
    const cfg = this.cfg;
    const since = new Date(Date.now() - cfg.tierWindowDays * 86_400_000);
    const completed = await this.prisma.appointment.count({
      where: { professionalId: pro.id, status: 'COMPLETED', startDatetime: { gte: since } },
    });
    const next: { tier: ProfessionalTier; appts: number } | null =
      pro.rewardTier === 'BRONZE'
        ? { tier: 'SILVER', appts: cfg.tierApptThresholds.SILVER }
        : pro.rewardTier === 'SILVER'
          ? { tier: 'GOLD', appts: cfg.tierApptThresholds.GOLD }
          : pro.rewardTier === 'GOLD'
            ? { tier: 'PLATINUM', appts: cfg.tierApptThresholds.PLATINUM }
            : null;
    const eligibleToAccrue =
      pro.isVerified &&
      Number(pro.averageRating) >= cfg.eligibilityMinRating &&
      pro.totalReviews >= cfg.eligibilityMinReviews;
    return {
      tier: pro.rewardTier,
      rentalCreditBalance: pro.rentalCreditBalance, // ARS; el front lo muestra como "≈ X horas gratis"
      grantRate: cfg.grantRates[pro.rewardTier] ?? 0,
      completedLast90d: completed,
      nextTier: next?.tier ?? null,
      apptsToNextTier: next ? Math.max(next.appts - completed, 0) : 0,
      eligibleToAccrue,
    };
  }

  async ledger(userId: string) {
    const pro = await this.requirePro(userId);
    return this.prisma.rentalCreditLedger.findMany({
      where: { professionalId: pro.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private async requirePro(userId: string) {
    const pro = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        rewardTier: true,
        rentalCreditBalance: true,
        isVerified: true,
        averageRating: true,
        totalReviews: true,
      },
    });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }
}
