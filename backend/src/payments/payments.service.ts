import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Transaction, TransactionType } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../common/audit/audit.service';
import { platformCommission, round2 } from '../common/money/money.util';
import { EncryptionService } from '../crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProRewardsService } from '../pro-rewards/pro-rewards.service';
import { PromotionsService } from '../promotions/promotions.service';
import { PAYMENT_PROVIDER, PaymentProviderPort } from './ports/payment-provider.port';

const MP = 'MERCADO_PAGO' as const;
const STATE_TTL_MS = 15 * 60_000;
const REFRESH_WINDOW_MS = 30 * 86_400_000; // renovar tokens que vencen en < 30 días
const SUBSIDY_RECONCILE_AGE_MS = 5 * 60_000; // subsidio PENDING más viejo que esto → reconciliar
const SUBSIDY_DEADLETTER_AGE_MS = 3 * 86_400_000; // PENDING irrecuperable por >3 días → restituir (fail-closed)
const SUBSIDY_SWEEP_WINDOW_MS = 7 * 86_400_000; // barrer alquileres capturados sin subsidiar de ≤ 7 días

interface AuthorizeInput {
  type: TransactionType;
  sellerUserId: string;
  payerUserId: string;
  payerEmail: string;
  cardToken: string;
  grossAmount: string; // Decimal string
  applicationFee?: string;
  paymentMethodId?: string;
  appointmentId?: string;
  spaceBookingId?: string;
  idempotencyKey: string;
  description?: string;
}

/**
 * Orquestación de pagos (Paso 5, CLAUDE.md §6). Modelo marketplace 1:1: el pago se crea con el
 * token OAuth del VENDEDOR (descifrado acá) y la comisión va como `application_fee`. La plataforma
 * NO custodia fondos. Dos pasos: authorize (reserva) → capture (parcial al completar). Idempotencia
 * por `Transaction.idempotencyKey`. Cada captura escribe el doble asiento en `LedgerEntry` (registro).
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProviderPort,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly proRewards: ProRewardsService,
    private readonly promotions: PromotionsService,
  ) {}

  private get baseUrl(): string {
    return this.config.get<string>('app.baseUrl') ?? 'http://localhost:3000';
  }
  private get statePepper(): string {
    return this.config.get<string>('authTokenPepper') ?? '';
  }
  private oauthRedirectUri(): string {
    return `${this.baseUrl}/payments/oauth/callback`;
  }

  // ============================================================ OAuth vendedor

  async createOnboardingLink(userId: string): Promise<{ url: string }> {
    const state = this.signState(userId);
    return this.provider.createSellerLink({ redirectUri: this.oauthRedirectUri(), state });
  }

  async handleOAuthCallback(code: string, state: string) {
    const userId = this.verifyState(state);
    const tokens = await this.provider.exchangeOAuthCode({
      code,
      redirectUri: this.oauthRedirectUri(),
    });
    const expiresAt = new Date(Date.now() + tokens.expiresInSeconds * 1000);
    const data = {
      collectorId: tokens.collectorId,
      accessToken: this.encryption.encrypt(tokens.accessToken),
      refreshToken: tokens.refreshToken ? this.encryption.encrypt(tokens.refreshToken) : null,
      expiresAt,
      status: 'LINKED' as const,
    };
    await this.prisma.paymentSellerAccount.upsert({
      where: { userId_provider: { userId, provider: MP } },
      create: { userId, provider: MP, ...data },
      update: data,
    });
    await this.audit.log({
      actorUserId: userId,
      action: 'SELLER_ACCOUNT_LINKED',
      entityType: 'PaymentSellerAccount',
      entityId: userId,
      after: { collectorId: tokens.collectorId },
    });
    return { linked: true, collectorId: tokens.collectorId };
  }

  /** Estado de la cuenta de cobro del vendedor (sin exponer tokens). */
  async sellerAccountStatus(userId: string) {
    const acc = await this.prisma.paymentSellerAccount.findUnique({
      where: { userId_provider: { userId, provider: MP } },
      select: { status: true, collectorId: true, expiresAt: true, updatedAt: true },
    });
    return acc ?? { status: 'NOT_LINKED' };
  }

  /** Job: renueva tokens de vendedores próximos a vencer (MP expira ~6 meses). */
  async refreshExpiringSellers(): Promise<number> {
    const soon = new Date(Date.now() + REFRESH_WINDOW_MS);
    const accounts = await this.prisma.paymentSellerAccount.findMany({
      where: { status: 'LINKED', expiresAt: { lte: soon }, refreshToken: { not: null } },
      take: 200,
    });
    let renewed = 0;
    for (const a of accounts) {
      try {
        const rt = this.encryption.decrypt(a.refreshToken!);
        const tokens = await this.provider.refreshOAuthToken(rt);
        await this.prisma.paymentSellerAccount.update({
          where: { id: a.id },
          data: {
            accessToken: this.encryption.encrypt(tokens.accessToken),
            refreshToken: tokens.refreshToken
              ? this.encryption.encrypt(tokens.refreshToken)
              : a.refreshToken,
            expiresAt: new Date(Date.now() + tokens.expiresInSeconds * 1000),
          },
        });
        renewed += 1;
      } catch (e) {
        this.logger.error(`No se pudo renovar token del vendedor ${a.userId}: ${e}`);
      }
    }
    return renewed;
  }

  // ============================================================ dominio

  private get maxGivebackRatio(): number {
    return this.config.get<number>('gamification.maxGivebackRatio') ?? 0.5;
  }

  // --- redención de créditos de alquiler (Fase 2) ---
  private get redemptionEnabled(): boolean {
    return this.config.get<boolean>('proRewards.redemptionEnabled') ?? false;
  }
  private get perRedemptionCapPct(): number {
    return this.config.get<number>('proRewards.perRedemptionCapPct') ?? 0.5;
  }
  private get minSubsidyAmount(): string {
    return this.config.get<string>('proRewards.minSubsidyAmount') ?? '1.00';
  }
  private get platformUserId(): string | undefined {
    return this.config.get<string>('mp.platformUserId');
  }

  /** Token del vendedor, o null si no tiene cuenta LINKED (para gates que no deben lanzar). */
  private async sellerTokenOrNull(
    userId: string,
  ): Promise<{ collectorId: string; accessToken: string } | null> {
    const acc = await this.prisma.paymentSellerAccount.findUnique({
      where: { userId_provider: { userId, provider: MP } },
    });
    if (!acc || acc.status !== 'LINKED') {
      return null;
    }
    return { collectorId: acc.collectorId, accessToken: this.encryption.decrypt(acc.accessToken) };
  }

  /**
   * Autoriza el pago del SERVICIO (cliente → profesional). Comisión = application_fee. Si el cliente
   * aplica una `RewardRedemption` (puntos), el descuento se financia de la comisión de la plataforma
   * (el profesional cobra su precio completo): se bajan TANTO el monto que paga el cliente COMO el
   * application_fee por el mismo descuento. REGLA DE RENTABILIDAD: el descuento financiado nunca
   * supera maxGivebackRatio × comisión → la toma neta nunca baja de (1-ratio) × comisión.
   */
  async authorizeAppointmentService(
    appointmentId: string,
    cardToken: string,
    payerEmail: string,
    redemptionId?: string,
    promoCode?: string,
  ) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        totalAmount: true,
        clientId: true,
        client: { select: { userId: true } },
        professional: { select: { userId: true, commissionRate: true } },
      },
    });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }
    const gross = round2(appt.totalAmount.toString());

    // 1) Promo del PROFESIONAL (pro-funded): se RESERVA atómicamente ANTES de aplicar (registra el uso
    //    bajo lock → maxRedemptions autoritativo, idempotente por turno). La comisión se calcula sobre
    //    el precio CON descuento → el pro absorbe el descuento; la plataforma cede su % sobre esa parte.
    const proPromo = promoCode ? await this.promotions.resolveProPromo(promoCode, appointmentId) : null;
    let proDiscount = round2(0);
    if (proPromo && proPromo.discount.greaterThan(0)) {
      const applied = await this.promotions.reserveProPromo(proPromo.promotionId, appointmentId, proPromo.discount);
      if (applied) {
        proDiscount = applied; // solo se aplica si se reservó (tope no alcanzado)
      }
    }
    const grossAfterPro = round2(gross.sub(proDiscount));
    const commission = platformCommission(grossAfterPro, appt.professional.commissionRate.toString());

    let tx;
    try {
      // 2) Descuento de fidelidad del CLIENTE (platform-funded): baja el fee también, acotado.
      const clientDiscount = redemptionId
        ? await this.resolveClientDiscount(redemptionId, appt.clientId, grossAfterPro, commission)
        : round2(0);
      const grossToCharge = round2(grossAfterPro.sub(clientDiscount)); // el cliente paga menos (ambas)
      const feeToCharge = round2(commission.sub(clientDiscount)); // solo el descuento del cliente baja el fee

      const anyDiscount = proDiscount.add(clientDiscount).greaterThan(0);
      tx = await this.authorizeTx({
        type: 'SERVICE_PAYMENT',
        sellerUserId: appt.professional.userId,
        payerUserId: appt.client.userId,
        payerEmail,
        cardToken,
        grossAmount: grossToCharge.toFixed(2),
        applicationFee: feeToCharge.toFixed(2),
        appointmentId,
        idempotencyKey: `svc-auth-${appointmentId}`,
        description: anyDiscount ? 'FlexWi — servicio (con descuento)' : 'FlexWi — servicio',
      });

      // Marcar la redención de fidelidad usada (idempotente) recién tras autorizar OK.
      if (redemptionId && clientDiscount.greaterThan(0)) {
        await this.prisma.rewardRedemption.updateMany({
          where: { id: redemptionId, usedAt: null },
          data: { usedAt: new Date(), appointmentId },
        });
      }
    } catch (e) {
      // Autorización fallida/rechazada → liberar la reserva de la promo del pro (no consumir el tope).
      if (proDiscount.greaterThan(0)) {
        await this.promotions.releaseProPromo(appointmentId);
      }
      throw e;
    }
    return tx;
  }

  /** Descuento de una redención de puntos, ACOTADO a la regla de rentabilidad (giveback ≤ tope×comisión). */
  private async resolveClientDiscount(
    redemptionId: string,
    clientId: string,
    gross: Decimal,
    commission: Decimal,
  ): Promise<Decimal> {
    const r = await this.prisma.rewardRedemption.findUnique({
      where: { id: redemptionId },
      select: {
        clientId: true,
        usedAt: true,
        expiresAt: true,
        reward: { select: { rewardType: true, discountPct: true, value: true } },
      },
    });
    if (!r || r.clientId !== clientId) {
      throw new BadRequestException('Recompensa inválida');
    }
    if (r.usedAt) {
      throw new BadRequestException('La recompensa ya fue usada');
    }
    if (r.expiresAt && r.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('La recompensa venció');
    }
    const value = r.reward.value ? round2(r.reward.value.toString()) : null;
    let raw = round2(0);
    if (r.reward.rewardType === 'DISCOUNT_FIXED') {
      raw = value ?? round2(0);
    } else if (r.reward.rewardType === 'DISCOUNT_PCT') {
      const pct = r.reward.discountPct ? round2(r.reward.discountPct.toString()).div(100) : round2(0);
      raw = round2(gross.mul(pct));
      if (value) raw = Decimal.min(raw, value); // cap en ARS del %
    } else if (r.reward.rewardType === 'FREE_SERVICE') {
      raw = value ? Decimal.min(value, gross) : gross;
    }
    // Rentabilidad: nunca más que maxGivebackRatio × comisión, ni más que el bruto.
    const maxGiveback = round2(commission.mul(this.maxGivebackRatio));
    const applied = Decimal.min(raw, gross, maxGiveback);
    return applied.lessThan(0) ? round2(0) : round2(applied);
  }

  /** Captura el pago del servicio al completar el turno (monto total del servicio). */
  async captureAppointmentService(appointmentId: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { appointmentId, type: 'SERVICE_PAYMENT', status: 'AUTHORIZED' },
    });
    if (!tx) {
      return null; // sin autorización previa (p. ej. flujo sin pago); nada que capturar
    }
    const sellerUserId = await this.sellerUserIdForTx(tx);
    const captured = await this.captureTx(tx, sellerUserId);
    // Premios del pro: acuñar créditos de alquiler sobre la comisión REALIZADA (best-effort,
    // idempotente; nunca bloquea la captura). Solo servicio COMPLETADO, nunca no-show/refund.
    await this.proRewards.accrueFromServiceCapture(captured).catch((e) => {
      this.logger.error(`Acuñación de premios falló para appt ${appointmentId}: ${e}`);
    });
    return captured;
  }

  /** No-show: captura solo la penalidad de la autorización del servicio; el resto se anula. */
  async captureNoShowPenalty(appointmentId: string, penaltyAmount: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { appointmentId, type: 'SERVICE_PAYMENT', status: 'AUTHORIZED' },
    });
    if (!tx) {
      return null;
    }
    const gross = round2(tx.grossAmount.toString());
    // Acotar la penalidad a [0, autorizado].
    const penalty = round2(
      penaltyAmount ? penaltyAmount : '0',
    );
    const capped = penalty.greaterThan(gross) ? gross : penalty;
    const sellerUserId = await this.sellerUserIdForTx(tx);
    const captured = await this.captureTx(tx, sellerUserId, capped.toFixed(2), 'NO_SHOW_PENALTY');
    await this.prisma.noShowPenalty.create({
      data: {
        appointmentId,
        clientId: (
          await this.prisma.appointment.findUniqueOrThrow({
            where: { id: appointmentId },
            select: { clientId: true },
          })
        ).clientId,
        amount: capped.toFixed(2),
        transactionId: captured?.id,
      },
    });
    return captured;
  }

  /** Autoriza el alquiler (profesional → dueño). Comisión de plataforma configurable (0 MVP). */
  async authorizeRental(spaceBookingId: string, cardToken: string, payerEmail: string) {
    const booking = await this.prisma.spaceBooking.findUnique({
      where: { id: spaceBookingId },
      select: {
        id: true,
        totalAmount: true,
        professional: { select: { userId: true } },
        space: { select: { venue: { select: { owner: { select: { userId: true } } } } } },
      },
    });
    if (!booking) {
      throw new NotFoundException('Reserva no encontrada');
    }
    const gross = round2(booking.totalAmount.toString());
    const feeRate = round2(this.config.get<number>('rentalPlatformFeeRate') ?? 0);
    const fee = round2(gross.mul(feeRate));
    return this.authorizeTx({
      type: 'SPACE_RENTAL',
      sellerUserId: booking.space.venue.owner.userId,
      payerUserId: booking.professional.userId,
      payerEmail,
      cardToken,
      grossAmount: gross.toFixed(2),
      applicationFee: fee.greaterThan(0) ? fee.toFixed(2) : undefined,
      spaceBookingId,
      idempotencyKey: `rent-auth-${spaceBookingId}`,
      description: 'FlexWi — alquiler',
    });
  }

  /** Captura el alquiler por el tiempo real usado (monto acotado al bloque, calculado por metered). */
  async captureRental(spaceBookingId: string, actualAmount: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { spaceBookingId, type: 'SPACE_RENTAL', status: 'AUTHORIZED' },
    });
    if (!tx) {
      return null;
    }
    const gross = round2(tx.grossAmount.toString());
    const amount = round2(actualAmount);
    const capped = amount.greaterThan(gross) ? gross : amount;
    // Promo de alquiler del DUEÑO (owner-funded): baja lo que paga el pro Y lo que recibe el dueño
    // (el dueño la absorbe). 0 costo de plataforma. Se RESERVA atómicamente ANTES de aplicar (registra
    // el canje bajo lock → oncePerPro/maxRedemptions autoritativos, idempotente por bloque) y el
    // descuento SOLO se aplica si se reservó (fail-closed: si el tope se agotó, se cobra el alquiler pleno).
    const promo = await this.promotions.resolveRentalPromo(spaceBookingId);
    let promoDiscount = round2(0);
    if (promo && promo.discount.greaterThan(0)) {
      const applied = await this.promotions.reserveRentalRedemption(
        promo.promoId,
        spaceBookingId,
        promo.professionalId,
        promo.discount,
      );
      if (applied) {
        promoDiscount = applied;
      }
    }
    const finalAmount = Decimal.max(round2(capped.sub(promoDiscount)), round2(0));
    const sellerUserId = await this.sellerUserIdForTx(tx);
    return this.captureTx(tx, sellerUserId, finalAmount.toFixed(2));
  }

  // ========================================= redención de créditos de alquiler (Fase 2)

  /**
   * Aplica el descuento de alquiler ("silla más barata") tras capturar un alquiler: el dueño YA
   * cobró el 100% (captureRental corre antes e independiente), y la plataforma le paga al PRO un
   * REBATE (payout plataforma→pro) por el subsidio, consumiendo sus créditos. El dueño NUNCA es
   * amortiguador y fail-closed es trivial (ninguna rama toca la tx del alquiler ni al dueño).
   * Resuelve el alquiler por `spaceBookingId` (NO por un objeto en memoria) para ser recuperable
   * por el sweep/reconciliación (FM-1). Idempotente por `subsidy-${spaceBookingId}`.
   */
  async subsidizeRentalIfEligible(spaceBookingId: string): Promise<void> {
    if (!this.redemptionEnabled) {
      return;
    }
    const rentalTx = await this.prisma.transaction.findFirst({
      where: { spaceBookingId, type: 'SPACE_RENTAL', status: 'CAPTURED' },
      select: { id: true, grossAmount: true },
    });
    if (!rentalTx) {
      return; // el alquiler aún no se capturó (o no hubo pago)
    }
    // Idempotencia temprana: si ya existe el subsidio (CAPTURED/PENDING/CANCELLED), no re-intentar acá.
    const existing = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: `subsidy-${spaceBookingId}` },
      select: { id: true },
    });
    if (existing) {
      return; // un PENDING lo resuelve la reconciliación; un terminal ya está cerrado
    }
    const booking = await this.prisma.spaceBooking.findUnique({
      where: { id: spaceBookingId },
      select: { professional: { select: { id: true, userId: true, rentalCreditBalance: true } } },
    });
    if (!booking) {
      return;
    }
    const pro = booking.professional;
    const balance = round2(pro.rentalCreditBalance.toString());
    if (balance.lessThanOrEqualTo(0)) {
      return;
    }
    const platformUserId = this.platformUserId;
    if (!platformUserId) {
      return; // sin cuenta de plataforma configurada → fail-closed (pro pagó completo)
    }
    const platformToken = await this.sellerTokenOrNull(platformUserId);
    const proAccount = await this.sellerTokenOrNull(pro.userId);
    if (!platformToken || !proAccount) {
      return; // alguna cuenta MP no LINKED → fail-closed
    }
    // Monto: min(balance, cap × alquiler CAPTURADO). El cap garantiza que el pro paga ≥(1-cap) del
    // bolsillo. La rentabilidad global ya está garantizada en la acuñación (maxGivebackRatio).
    const rentalCaptured = round2(rentalTx.grossAmount.toString());
    const cap = round2(rentalCaptured.mul(this.perRedemptionCapPct));
    const subsidy = Decimal.min(balance, cap);
    if (subsidy.lessThanOrEqualTo(round2(this.minSubsidyAmount))) {
      return; // no gastar fee de payout en montos ínfimos
    }

    // FASE 1 (atómica, sin gateway): crear la tx PENDING + reservar créditos FIFO.
    let subsidyTxId: string;
    let consumed: Decimal;
    try {
      const res = await this.prisma.$transaction(async (db) => {
        const created = await db.transaction.create({
          data: {
            type: 'RENTAL_SUBSIDY',
            provider: MP,
            spaceBookingId,
            payerUserId: platformUserId,
            beneficiaryUserId: pro.userId,
            grossAmount: subsidy.toFixed(2),
            currency: 'ARS',
            status: 'PENDING',
            idempotencyKey: `subsidy-${spaceBookingId}`,
          },
        });
        const c = await this.proRewards.reserveRentalCredits(
          pro.id,
          subsidy,
          created.id,
          spaceBookingId,
          db,
        );
        if (c.lessThanOrEqualTo(0)) {
          throw new Error('reserve-empty'); // rollback: no dejar un PENDING sin créditos reservados
        }
        if (!c.equals(subsidy)) {
          // Reservó menos por carrera → ajustar el gross al monto real reservado.
          await db.transaction.update({ where: { id: created.id }, data: { grossAmount: c.toFixed(2) } });
        }
        return { txId: created.id, consumed: c };
      });
      subsidyTxId = res.txId;
      consumed = res.consumed;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return; // carrera: otro checkout creó el subsidio; el ganador lo maneja
      }
      this.logger.error(`Subsidio Fase 1 falló para booking ${spaceBookingId}: ${e}`);
      return;
    }

    // FASE 2 (gateway, fuera de la tx): payout plataforma→pro.
    try {
      const result = await this.provider.payout({
        fromAccessToken: platformToken.accessToken,
        fromCollectorId: platformToken.collectorId,
        toCollectorId: proAccount.collectorId,
        amount: consumed.toFixed(2),
        currency: 'ARS',
        idempotencyKey: `subsidy-payout-${spaceBookingId}`,
        description: `Rebate de alquiler ${spaceBookingId}`,
      });
      if (result.status === 'completed') {
        await this.confirmSubsidy(subsidyTxId, result.gatewayPayoutId, consumed, platformUserId, pro.userId, spaceBookingId);
      } else if (result.status === 'rejected' || result.status === 'failed') {
        await this.rollbackSubsidy(subsidyTxId); // rechazo definitivo → restituir créditos
      }
      // 'processing' → dejar PENDING; reconcileStaleSubsidies confirma/rollback luego.
    } catch (e) {
      // Timeout/red → dejar PENDING; la reconciliación RE-INVOCA payout (idempotente) y resuelve (FM-2).
      this.logger.error(`Payout de subsidio ${subsidyTxId} sin confirmar (queda PENDING): ${e}`);
    }
  }

  /** Confirma un subsidio pagado: CAS PENDING→CAPTURED + par de asientos. Solo el ganador escribe. */
  private async confirmSubsidy(
    subsidyTxId: string,
    gatewayPayoutId: string,
    consumed: Decimal,
    platformUserId: string,
    proUserId: string,
    spaceBookingId: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      const won = await db.transaction.updateMany({
        where: { id: subsidyTxId, status: 'PENDING' },
        data: {
          status: 'CAPTURED',
          capturedAt: new Date(),
          gatewayPayoutId,
          netToSellerAmount: consumed.toFixed(2),
        },
      });
      if (won.count === 0) {
        return; // ya resuelto por otra rama (idempotente) — SOLO el ganador escribe el ledger
      }
      await db.ledgerEntry.create({
        data: {
          accountUserId: platformUserId,
          entryType: 'RENTAL_SUBSIDY_EXPENSE',
          amount: consumed.negated().toFixed(2),
          spaceBookingId,
          transactionId: subsidyTxId,
          description: 'Subsidio de alquiler (egreso plataforma)',
        },
      });
      await db.ledgerEntry.create({
        data: {
          accountUserId: proUserId,
          entryType: 'RENTAL_SUBSIDY_CREDIT',
          amount: consumed.toFixed(2),
          spaceBookingId,
          transactionId: subsidyTxId,
          description: 'Subsidio de alquiler (rebate al pro)',
        },
      });
      await this.audit.log(
        { actorUserId: null, action: 'RENTAL_SUBSIDY_CONFIRMED', entityType: 'Transaction', entityId: subsidyTxId, after: { consumed: consumed.toFixed(2), payoutId: gatewayPayoutId } },
        db,
      );
    });
  }

  /** Revierte un subsidio no pagado: CAS PENDING→CANCELLED + restitución. Solo el ganador restituye. */
  private async rollbackSubsidy(subsidyTxId: string): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      const tx = await db.transaction.findUnique({
        where: { id: subsidyTxId },
        select: { status: true, grossAmount: true, beneficiaryUserId: true, spaceBookingId: true },
      });
      if (!tx || tx.status !== 'PENDING') {
        return;
      }
      const won = await db.transaction.updateMany({
        where: { id: subsidyTxId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      if (won.count === 0) {
        return; // solo el ganador restituye (idempotente)
      }
      if (tx.beneficiaryUserId) {
        const proProfile = await db.professionalProfile.findUnique({
          where: { userId: tx.beneficiaryUserId },
          select: { id: true },
        });
        if (proProfile) {
          await this.proRewards.restoreRentalCredits(
            proProfile.id,
            round2(tx.grossAmount.toString()),
            subsidyTxId,
            tx.spaceBookingId,
            db,
          );
        }
      }
      await this.audit.log(
        { actorUserId: null, action: 'RENTAL_SUBSIDY_CANCELLED', entityType: 'Transaction', entityId: subsidyTxId, after: { amount: tx.grossAmount.toString() } },
        db,
      );
    });
  }

  /**
   * Job: reconcilia subsidios PENDING viejos (crash entre Fase 1 y 2, o timeout de payout). RE-INVOCA
   * payout() con la MISMA idempotencyKey → MP deduplica y devuelve el canónico (FM-2): completed→confirm,
   * rejected→rollback, processing→dejar.
   */
  async reconcileStaleSubsidies(): Promise<number> {
    const cutoff = new Date(Date.now() - SUBSIDY_RECONCILE_AGE_MS);
    const deadline = new Date(Date.now() - SUBSIDY_DEADLETTER_AGE_MS);
    const pending = await this.prisma.transaction.findMany({
      where: { type: 'RENTAL_SUBSIDY', status: 'PENDING', createdAt: { lt: cutoff } },
      select: {
        id: true,
        spaceBookingId: true,
        grossAmount: true,
        payerUserId: true,
        beneficiaryUserId: true,
        createdAt: true,
      },
      take: 200,
    });
    let resolved = 0;
    for (const tx of pending) {
      const stuck = tx.createdAt < deadline; // superó el umbral de dead-letter
      try {
        const outcome = await this.resolvePendingSubsidy(tx);
        if (outcome === 'confirmed' || outcome === 'rolledback') {
          resolved += 1;
          continue;
        }
        // 'pending' (processing) o 'noaccount' (cuenta des-linkeada): si ya lleva demasiado tiempo
        // atascado → dead-letter FAIL-CLOSED: restituir los créditos al pro + flag admin (no dejar
        // el crédito consumido para siempre ni reintentar infinito).
        if (stuck) {
          await this.deadLetterSubsidy(tx.id, outcome, tx.grossAmount.toString());
          resolved += 1;
        }
      } catch (e) {
        // payout lanzó (token muerto/red): si ya está stuck → dead-letter; si no, reintentar luego.
        if (stuck) {
          await this.deadLetterSubsidy(tx.id, 'error', tx.grossAmount.toString());
          resolved += 1;
        } else {
          this.logger.error(`Reconciliación de subsidio ${tx.id} falló (se reintenta): ${e}`);
        }
      }
    }
    return resolved;
  }

  /**
   * Consulta el estado REAL del payout re-invocándolo con la misma idempotencyKey (MP deduplica) y
   * resuelve: completed→confirm, rejected/failed→rollback, processing→'pending'. 'noaccount' si falta
   * alguna cuenta MP. Compartido por la reconciliación y el manejo de refund (no asumir "PENDING = no pagado").
   */
  private async resolvePendingSubsidy(tx: {
    id: string;
    spaceBookingId: string | null;
    grossAmount: Prisma.Decimal;
    payerUserId: string;
    beneficiaryUserId: string | null;
  }): Promise<'confirmed' | 'rolledback' | 'pending' | 'noaccount'> {
    if (!tx.spaceBookingId || !tx.beneficiaryUserId) {
      return 'noaccount';
    }
    const platformToken = await this.sellerTokenOrNull(tx.payerUserId);
    const proAccount = await this.sellerTokenOrNull(tx.beneficiaryUserId);
    if (!platformToken || !proAccount) {
      return 'noaccount';
    }
    const amount = round2(tx.grossAmount.toString());
    const result = await this.provider.payout({
      fromAccessToken: platformToken.accessToken,
      fromCollectorId: platformToken.collectorId,
      toCollectorId: proAccount.collectorId,
      amount: amount.toFixed(2),
      currency: 'ARS',
      idempotencyKey: `subsidy-payout-${tx.spaceBookingId}`,
    });
    if (result.status === 'completed') {
      await this.confirmSubsidy(tx.id, result.gatewayPayoutId, amount, tx.payerUserId, tx.beneficiaryUserId, tx.spaceBookingId);
      return 'confirmed';
    }
    if (result.status === 'rejected' || result.status === 'failed') {
      await this.rollbackSubsidy(tx.id);
      return 'rolledback';
    }
    return 'pending';
  }

  /** Dead-letter fail-closed: restituye créditos de un subsidio irrecuperable + audita para revisión. */
  private async deadLetterSubsidy(subsidyTxId: string, reason: string, amount: string): Promise<void> {
    await this.rollbackSubsidy(subsidyTxId).catch((e) =>
      this.logger.error(`Dead-letter rollback de subsidio ${subsidyTxId} falló: ${e}`),
    );
    await this.audit
      .log({
        actorUserId: null,
        action: 'RENTAL_SUBSIDY_DEAD_LETTERED',
        entityType: 'Transaction',
        entityId: subsidyTxId,
        after: { reason, amount },
      })
      .catch(() => undefined);
  }

  /**
   * Job durable (FM-1): barre alquileres CAPTURADOS recientes SIN subsidio asociado y dispara la
   * redención. Cubre el hueco cuando un crash entre captura del alquiler y Fase 1 dejó al pro sin
   * su rebate (el retorno en memoria de captureRental no es un disparador durable). Idempotente.
   */
  async sweepUnsubsidizedRentals(): Promise<number> {
    if (!this.redemptionEnabled) {
      return 0;
    }
    const cutoff = new Date(Date.now() - SUBSIDY_SWEEP_WINDOW_MS);
    const rentals = await this.prisma.transaction.findMany({
      where: {
        type: 'SPACE_RENTAL',
        status: 'CAPTURED',
        capturedAt: { gte: cutoff },
        spaceBookingId: { not: null },
        spaceBooking: { transactions: { none: { type: 'RENTAL_SUBSIDY' } } },
      },
      select: { spaceBookingId: true },
      take: 200,
    });
    let swept = 0;
    for (const r of rentals) {
      if (!r.spaceBookingId) {
        continue;
      }
      await this.subsidizeRentalIfEligible(r.spaceBookingId).catch((e) =>
        this.logger.error(`Sweep de subsidio para booking ${r.spaceBookingId} falló: ${e}`),
      );
      swept += 1;
    }
    return swept;
  }

  /**
   * Reembolso/chargeback de un ALQUILER que fue subsidiado (FM-7). Un subsidio PENDING NO es
   * "no pagado" a ciegas: el payout puede estar EN VUELO (processing). Se resuelve el estado real
   * primero (re-invoca payout idempotente): rejected→rollback (créditos restituidos, sin cash);
   * completed→se pagó igual→flag admin (no restituir, no doble beneficio); processing→dejar (lo
   * cierra la reconciliación). Un subsidio ya CAPTURED → rebate pagado → fuga ACOTADA (≤ maxGiveback)
   * → flag admin (no clawback de cash en el MVP).
   */
  async handleRentalRefundSubsidy(spaceBookingId: string): Promise<void> {
    const subsidy = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: `subsidy-${spaceBookingId}` },
      select: {
        id: true,
        status: true,
        grossAmount: true,
        spaceBookingId: true,
        payerUserId: true,
        beneficiaryUserId: true,
      },
    });
    if (!subsidy) {
      return;
    }
    const flagOrphan = () =>
      this.audit.log({
        actorUserId: null,
        action: 'RENTAL_SUBSIDY_ORPHANED_BY_REFUND',
        entityType: 'Transaction',
        entityId: subsidy.id,
        after: { amount: subsidy.grossAmount.toString(), spaceBookingId },
      });
    if (subsidy.status === 'PENDING') {
      const outcome = await this.resolvePendingSubsidy(subsidy);
      if (outcome === 'confirmed') {
        await flagOrphan(); // el rebate se pagó igual → como CAPTURED, sin restituir
      }
      // rolledback → créditos ya restituidos (no se pagó cash); pending → reconcile lo cierra.
    } else if (subsidy.status === 'CAPTURED') {
      await flagOrphan();
    }
  }

  /** Libera la reserva de la promo del pro de un turno (si la confirmación se anuló tras autorizar). */
  async releaseServicePromo(appointmentId: string): Promise<void> {
    await this.promotions.releaseProPromo(appointmentId);
  }

  /** Anula una autorización no capturada (p. ej. si la confirmación del turno falló tras autorizar). */
  async cancelAuthorization(transactionId: string): Promise<void> {
    const tx = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!tx || tx.status !== 'AUTHORIZED' || !tx.gatewayPaymentId) {
      return;
    }
    try {
      const sellerUserId = await this.sellerUserIdForTx(tx);
      const seller = await this.sellerToken(sellerUserId);
      await this.provider.cancelAuthorization(tx.gatewayPaymentId, seller.accessToken);
    } catch (e) {
      // Si la pasarela NO confirmó la anulación, dejamos la Transaction AUTHORIZED para que la
      // reconciliación reintente (no la marcamos CANCELLED en falso).
      this.logger.error(`No se pudo anular la autorización ${tx.id} en la pasarela: ${e}`);
      return;
    }
    await this.prisma.transaction.update({ where: { id: tx.id }, data: { status: 'CANCELLED' } });
  }

  /** Anula la autorización de servicio de un turno (no-show/cancelación): libera el hold. */
  async voidServiceAuthorization(appointmentId: string): Promise<void> {
    const tx = await this.prisma.transaction.findFirst({
      where: { appointmentId, type: 'SERVICE_PAYMENT', status: 'AUTHORIZED' },
      select: { id: true },
    });
    if (tx) {
      await this.cancelAuthorization(tx.id);
    }
  }

  /**
   * Reconciliación (job): resuelve autorizaciones que quedaron colgadas > 1h. Si el turno/reserva
   * ya está COMPLETED → captura (reintento de una captura best-effort perdida); si es terminal
   * (NO_SHOW/CANCELLED/EXPIRED) → anula el hold. Cierra el gap de autorizaciones huérfanas.
   */
  async reconcileStaleAuthorizations(): Promise<{ captured: number; cancelled: number }> {
    const cutoff = new Date(Date.now() - 60 * 60_000);
    const stale = await this.prisma.transaction.findMany({
      where: { status: 'AUTHORIZED', authorizedAt: { lte: cutoff } },
      take: 200,
      include: {
        appointment: { select: { status: true } },
        spaceBooking: { select: { status: true } },
      },
    });
    let captured = 0;
    let cancelled = 0;
    for (const tx of stale) {
      try {
        const apptStatus = tx.appointment?.status;
        const bookStatus = tx.spaceBooking?.status;
        if (apptStatus === 'COMPLETED' || bookStatus === 'COMPLETED') {
          const sellerUserId = await this.sellerUserIdForTx(tx);
          await this.captureTx(tx, sellerUserId);
          captured += 1;
        } else if (
          apptStatus === 'NO_SHOW' ||
          apptStatus === 'CANCELLED' ||
          apptStatus === 'EXPIRED' ||
          bookStatus === 'EXPIRED'
        ) {
          await this.cancelAuthorization(tx.id);
          cancelled += 1;
        }
      } catch (e) {
        this.logger.error(`Reconciliación de la transacción ${tx.id} falló: ${e}`);
      }
    }
    return { captured, cancelled };
  }

  async refund(transactionId: string, amount?: string) {
    const tx = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!tx) {
      throw new NotFoundException('Transacción no encontrada');
    }
    // Solo desde CAPTURED (un reembolso por transacción): sin un campo de monto-reembolsado
    // acumulado, permitir re-entrar desde PARTIALLY_REFUNDED sobre-reembolsaría y corrompería
    // el ledger. Multi-refund parcial = mejora futura (requiere `refundedAmount` en Transaction).
    if (tx.status !== 'CAPTURED') {
      throw new BadRequestException('Solo se reembolsa una transacción capturada (una vez)');
    }
    if (!tx.gatewayPaymentId) {
      throw new BadRequestException('Transacción sin pago en la pasarela');
    }
    const sellerUserId = await this.sellerUserIdForTx(tx);
    const seller = await this.sellerToken(sellerUserId);
    await this.provider.refund({
      gatewayPaymentId: tx.gatewayPaymentId,
      sellerAccessToken: seller.accessToken,
      amount,
      idempotencyKey: `refund-${tx.id}-${amount ?? 'full'}`,
    });
    const status = amount ? 'PARTIALLY_REFUNDED' : 'REFUNDED';
    await this.prisma.$transaction(async (db) => {
      await db.transaction.update({ where: { id: tx.id }, data: { status } });
      await db.ledgerEntry.create({
        data: {
          accountUserId: sellerUserId,
          entryType: 'REFUND',
          amount: round2(amount ?? tx.grossAmount.toString()).negated().toFixed(2),
          appointmentId: tx.appointmentId,
          spaceBookingId: tx.spaceBookingId,
          transactionId: tx.id,
          description: 'Reembolso',
        },
      });
      await this.audit.log(
        { actorUserId: null, action: 'PAYMENT_REFUNDED', entityType: 'Transaction', entityId: tx.id, after: { amount: amount ?? 'full' } },
        db,
      );
    });
    // Revertir premios acuñados sobre esta comisión (best-effort; no bloquea el reembolso).
    await this.proRewards
      .clawbackFromServiceRefund(tx, amount, tx.grossAmount.toString())
      .catch((e) => this.logger.error(`Clawback de premios falló para tx ${tx.id}: ${e}`));
    // Alquiler subsidiado reembolsado → resolver el subsidio (Fase 2, best-effort).
    if (tx.type === 'SPACE_RENTAL' && tx.spaceBookingId) {
      await this.handleRentalRefundSubsidy(tx.spaceBookingId).catch((e) =>
        this.logger.error(`Manejo de subsidio en refund de alquiler ${tx.id} falló: ${e}`),
      );
    }
    return { id: tx.id, status };
  }

  // ============================================================ webhooks

  /** Procesa un webhook de pago ya verificado + deduplicado: sincroniza la Transaction. */
  async syncPaymentFromGateway(gatewayPaymentId: string): Promise<void> {
    const tx = await this.prisma.transaction.findFirst({ where: { gatewayPaymentId } });
    if (!tx) {
      return; // pago que no mapea a ninguna transacción nuestra
    }
    const sellerUserId = await this.sellerUserIdForTx(tx);
    let seller;
    try {
      seller = await this.sellerToken(sellerUserId);
    } catch {
      return;
    }
    const result = await this.provider.getPayment(gatewayPaymentId, seller.accessToken);
    const mapped =
      result.status === 'captured'
        ? 'CAPTURED'
        : result.status === 'authorized'
          ? 'AUTHORIZED'
          : result.status === 'refunded'
            ? 'REFUNDED'
            : result.status === 'cancelled'
              ? 'CANCELLED'
              : 'REJECTED';
    if (mapped === tx.status) {
      return;
    }
    // No regresar desde un estado terminal de refund/cancelación (MP mantiene status='approved'
    // en un pago parcialmente reembolsado → no pisar PARTIALLY_REFUNDED/REFUNDED con CAPTURED).
    if (tx.status === 'REFUNDED' || tx.status === 'PARTIALLY_REFUNDED' || tx.status === 'CANCELLED') {
      return;
    }
    // Refund externo (chargeback) sobre un pago capturado: actualizar + asiento compensatorio.
    if (mapped === 'REFUNDED' && tx.status === 'CAPTURED') {
      await this.prisma.$transaction(async (db) => {
        await db.transaction.update({ where: { id: tx.id }, data: { status: 'REFUNDED' } });
        await db.ledgerEntry.create({
          data: {
            accountUserId: sellerUserId,
            entryType: 'REFUND',
            amount: round2(tx.grossAmount.toString()).negated().toFixed(2),
            appointmentId: tx.appointmentId,
            spaceBookingId: tx.spaceBookingId,
            transactionId: tx.id,
            description: 'Reembolso (webhook)',
          },
        });
        await this.audit.log(
          { actorUserId: null, action: 'PAYMENT_REFUNDED_WEBHOOK', entityType: 'Transaction', entityId: tx.id },
          db,
        );
      });
      // Chargeback = reembolso total: revertir premios acuñados (best-effort).
      await this.proRewards
        .clawbackFromServiceRefund(tx)
        .catch((e) => this.logger.error(`Clawback de premios (webhook) falló para tx ${tx.id}: ${e}`));
      if (tx.type === 'SPACE_RENTAL' && tx.spaceBookingId) {
        await this.handleRentalRefundSubsidy(tx.spaceBookingId).catch((e) =>
          this.logger.error(`Manejo de subsidio en chargeback de alquiler ${tx.id} falló: ${e}`),
        );
      }
      return;
    }
    await this.prisma.transaction.update({ where: { id: tx.id }, data: { status: mapped } });
  }

  // ============================================================ internals

  private async authorizeTx(input: AuthorizeInput): Promise<Transaction> {
    const existing = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return existing; // idempotente
    }
    const seller = await this.sellerToken(input.sellerUserId);

    let tx: Transaction;
    try {
      tx = await this.prisma.transaction.create({
        data: {
          type: input.type,
          provider: MP,
          appointmentId: input.appointmentId,
          spaceBookingId: input.spaceBookingId,
          payerUserId: input.payerUserId,
          grossAmount: input.grossAmount,
          platformFeeAmount: input.applicationFee ?? '0',
          currency: 'ARS',
          status: 'PENDING',
          idempotencyKey: input.idempotencyKey,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return this.prisma.transaction.findUniqueOrThrow({
          where: { idempotencyKey: input.idempotencyKey },
        });
      }
      throw e;
    }

    let result;
    try {
      result = await this.provider.authorize({
        cardToken: input.cardToken,
        amount: input.grossAmount,
        currency: 'ARS',
        payerEmail: input.payerEmail,
        sellerAccessToken: seller.accessToken,
        sellerCollectorId: seller.collectorId,
        applicationFee: input.applicationFee,
        paymentMethodId: input.paymentMethodId,
        idempotencyKey: input.idempotencyKey,
        description: input.description,
      });
    } catch (e) {
      await this.prisma.transaction.update({ where: { id: tx.id }, data: { status: 'REJECTED' } });
      throw e;
    }

    const status = result.status === 'authorized' ? 'AUTHORIZED' : result.status === 'captured' ? 'CAPTURED' : 'REJECTED';
    const updated = await this.prisma.transaction.update({
      where: { id: tx.id },
      data: {
        gatewayPaymentId: result.gatewayPaymentId,
        status,
        authorizedAt: status === 'AUTHORIZED' ? new Date() : undefined,
      },
    });
    await this.audit.log({
      actorUserId: null,
      action: 'PAYMENT_AUTHORIZED',
      entityType: 'Transaction',
      entityId: updated.id,
      after: { status, gatewayPaymentId: result.gatewayPaymentId },
    });
    if (status === 'REJECTED') {
      throw new BadRequestException(`El pago fue rechazado (${result.statusDetail ?? 'rejected'})`);
    }
    return updated;
  }

  private async captureTx(
    tx: Transaction,
    sellerUserId: string,
    amount?: string,
    typeOverride?: TransactionType,
  ): Promise<Transaction> {
    if (tx.status !== 'AUTHORIZED') {
      throw new BadRequestException('La transacción no está autorizada');
    }
    if (!tx.gatewayPaymentId) {
      throw new BadRequestException('Transacción sin pago en la pasarela');
    }
    const seller = await this.sellerToken(sellerUserId);
    const result = await this.provider.capture({
      gatewayPaymentId: tx.gatewayPaymentId,
      sellerAccessToken: seller.accessToken,
      amount,
      idempotencyKey: `cap-${tx.id}-${amount ?? 'full'}`,
    });

    const authorizedGross = round2(tx.grossAmount.toString());
    const captured = round2(amount ?? tx.grossAmount.toString());
    const fullFee = round2(tx.platformFeeAmount.toString());
    // Comisión: 0 sobre una penalidad de no-show (compensa al profesional, no es ingreso de
    // plataforma). En una captura normal, PRORRATEADA al monto capturado (una captura parcial no
    // puede cobrar la comisión del bloque completo: sobre-cobraría / dejaría neto negativo).
    const platformFee =
      typeOverride === 'NO_SHOW_PENALTY'
        ? round2(0)
        : authorizedGross.greaterThan(0)
          ? round2(fullFee.mul(captured).div(authorizedGross))
          : round2(0);
    // Fee de la pasarela (best-effort desde el raw); el neto es lo que le queda al vendedor.
    const gatewayFee = round2(this.extractGatewayFee(result.raw));
    const net = round2(captured.sub(platformFee).sub(gatewayFee));

    const updated = await this.prisma.$transaction(async (db) => {
      const u = await db.transaction.update({
        where: { id: tx.id },
        data: {
          status: 'CAPTURED',
          capturedAt: new Date(),
          grossAmount: captured.toFixed(2),
          platformFeeAmount: platformFee.toFixed(2),
          gatewayFeeAmount: gatewayFee.toFixed(2),
          netToSellerAmount: net.toFixed(2),
        },
      });
      await this.writeCaptureLedger(db, u, sellerUserId, net, platformFee, typeOverride ?? tx.type);
      await this.audit.log(
        { actorUserId: null, action: 'PAYMENT_CAPTURED', entityType: 'Transaction', entityId: tx.id, after: { captured: captured.toFixed(2), net: net.toFixed(2) } },
        db,
      );
      return u;
    });
    return updated;
  }

  private async writeCaptureLedger(
    db: Prisma.TransactionClient,
    tx: Transaction,
    sellerUserId: string,
    net: Decimal,
    platformFee: Decimal,
    type: TransactionType,
  ): Promise<void> {
    const base = {
      appointmentId: tx.appointmentId,
      spaceBookingId: tx.spaceBookingId,
      transactionId: tx.id,
    };
    if (type === 'SPACE_RENTAL') {
      await db.ledgerEntry.create({
        data: { ...base, accountUserId: sellerUserId, entryType: 'RENTAL_INCOME', amount: net.toFixed(2), description: 'Alquiler' },
      });
      await db.ledgerEntry.create({
        data: { ...base, accountUserId: tx.payerUserId, entryType: 'RENTAL_CHARGE', amount: net.negated().toFixed(2), description: 'Alquiler' },
      });
      return;
    }
    // SERVICE_PAYMENT / NO_SHOW_PENALTY: ingreso del profesional + registro de comisión.
    const entryType = type === 'NO_SHOW_PENALTY' ? 'NO_SHOW_COMPENSATION' : 'SERVICE_INCOME';
    await db.ledgerEntry.create({
      data: { ...base, accountUserId: sellerUserId, entryType, amount: net.toFixed(2), description: 'Servicio' },
    });
    if (platformFee.greaterThan(0)) {
      await db.ledgerEntry.create({
        data: { ...base, accountUserId: sellerUserId, entryType: 'PLATFORM_COMMISSION', amount: platformFee.negated().toFixed(2), description: 'Comisión plataforma' },
      });
    }
  }

  private extractGatewayFee(raw: unknown): string {
    try {
      const details = (raw as { fee_details?: Array<{ amount?: number }> })?.fee_details;
      if (Array.isArray(details)) {
        const sum = details.reduce((acc, d) => acc + (Number(d.amount) || 0), 0);
        return sum.toFixed(2);
      }
    } catch {
      /* best-effort */
    }
    return '0';
  }

  private async sellerToken(userId: string): Promise<{ collectorId: string; accessToken: string }> {
    const acc = await this.prisma.paymentSellerAccount.findUnique({
      where: { userId_provider: { userId, provider: MP } },
    });
    if (!acc || acc.status !== 'LINKED') {
      throw new BadRequestException('El vendedor no conectó su cuenta de cobro (Mercado Pago)');
    }
    return { collectorId: acc.collectorId, accessToken: this.encryption.decrypt(acc.accessToken) };
  }

  private async sellerUserIdForTx(tx: Transaction): Promise<string> {
    if (tx.type === 'SPACE_RENTAL' && tx.spaceBookingId) {
      const b = await this.prisma.spaceBooking.findUnique({
        where: { id: tx.spaceBookingId },
        select: { space: { select: { venue: { select: { owner: { select: { userId: true } } } } } } },
      });
      if (b) return b.space.venue.owner.userId;
    }
    if (tx.appointmentId) {
      const a = await this.prisma.appointment.findUnique({
        where: { id: tx.appointmentId },
        select: { professional: { select: { userId: true } } },
      });
      if (a) return a.professional.userId;
    }
    throw new BadRequestException('No se pudo resolver el vendedor de la transacción');
  }

  // ---- OAuth state firmado (CSRF) ----

  private signState(userId: string): string {
    const payload = `${userId}.${Date.now() + STATE_TTL_MS}`;
    const sig = createHmac('sha256', this.statePepper).update(payload).digest('hex');
    return Buffer.from(`${payload}.${sig}`).toString('base64url');
  }

  private verifyState(state: string): string {
    let decoded: string;
    try {
      decoded = Buffer.from(state, 'base64url').toString('utf8');
    } catch {
      throw new ForbiddenException('state inválido');
    }
    const [userId, exp, sig] = decoded.split('.');
    if (!userId || !exp || !sig) {
      throw new ForbiddenException('state inválido');
    }
    const expected = createHmac('sha256', this.statePepper).update(`${userId}.${exp}`).digest('hex');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('state inválido');
    }
    if (Number(exp) < Date.now()) {
      throw new ForbiddenException('state vencido');
    }
    return userId;
  }
}
