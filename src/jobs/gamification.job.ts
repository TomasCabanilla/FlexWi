import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { GamificationService } from '../gamification/gamification.service';

/**
 * Jobs de gamificación (Paso 7). No corren en NODE_ENV=test (se prueban llamando al service):
 *  - awardSweep: red de seguridad horaria — acredita puntos de turnos COMPLETED que el cableado
 *    inline pudo haberse perdido (idempotente).
 *  - expireStalePoints: vence saldos por inactividad (acota el pasivo).
 *  - reconcileLedger: verifica sum(pointsDelta)=pointsBalance y loguea derivas.
 */
@Injectable()
export class GamificationJob {
  private readonly logger = new Logger(GamificationJob.name);

  constructor(private readonly gamification: GamificationService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async awardCatchUp(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const swept = await this.gamification.awardSweep();
    if (swept) {
      this.logger.debug(`award catch-up: ${swept} turnos revisados`);
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async maintenance(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const expired = await this.gamification.expireStalePoints();
    const { checked, discrepancies } = await this.gamification.reconcileLedger();
    this.logger.debug(
      `mantenimiento puntos: ${expired} vencidos; ledger ${checked} clientes, ${discrepancies} derivas`,
    );
  }
}
