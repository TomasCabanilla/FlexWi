import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentsService } from '../payments/payments.service';
import { ProRewardsService } from '../pro-rewards/pro-rewards.service';

/**
 * Jobs de premios del profesional. No corren en NODE_ENV=test (se prueban llamando al service):
 *  - expireStaleCredits: vence lotes vivos pasados de expiresAt (acota el pasivo, idempotente).
 *  - recomputeAllTiers: recalcula niveles con la ventana móvil de 90d (perks/tasa de acuñación).
 *  - reconcileStaleSubsidies (Fase 2): cierra subsidios PENDING colgados (crash/timeout de payout).
 *  - sweepUnsubsidizedRentals (Fase 2): backstop durable que subsidia alquileres capturados sin rebate.
 */
@Injectable()
export class ProRewardsJob {
  private readonly logger = new Logger(ProRewardsJob.name);

  constructor(
    private readonly rewards: ProRewardsService,
    private readonly payments: PaymentsService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async expireCredits(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const { processed, expired } = await this.rewards.expireStaleCredits();
    if (processed) {
      this.logger.debug(`vencimiento créditos: ${processed} lotes, ARS ${expired}`);
    }
  }

  @Cron(CronExpression.EVERY_WEEK)
  async recomputeTiers(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const n = await this.rewards.recomputeAllTiers();
    this.logger.debug(`recompute niveles: ${n} profesionales`);
  }

  // Fase 2 (redención): sólo hacen algo si REWARD_REDEMPTION_ENABLED está encendido.
  @Cron(CronExpression.EVERY_10_MINUTES)
  async reconcileSubsidies(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const resolved = await this.payments.reconcileStaleSubsidies();
    if (resolved) {
      this.logger.debug(`reconciliación de subsidios: ${resolved} resueltos`);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async sweepSubsidies(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const swept = await this.payments.sweepUnsubsidizedRentals();
    if (swept) {
      this.logger.debug(`sweep de subsidios: ${swept} alquileres revisados`);
    }
  }
}
