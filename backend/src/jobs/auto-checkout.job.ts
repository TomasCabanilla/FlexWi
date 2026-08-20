import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MeteredService } from '../booking/metered.service';
import { PaymentsService } from '../payments/payments.service';

/**
 * Auto-checkout al fin del bloque (CLAUDE.md §6, anti-abuso). Si el profesional no marca
 * check-out, se cierra al endDatetime con autoCheckedOut=true: no puede pagar de menos
 * "olvidándose". También reconcilia autorizaciones de pago colgadas (Paso 5): captura reintentos
 * perdidos y anula holds huérfanos. No corre en NODE_ENV=test (se prueba llamando al service).
 */
@Injectable()
export class AutoCheckoutJob {
  private readonly logger = new Logger(AutoCheckoutJob.name);

  constructor(
    private readonly metered: MeteredService,
    private readonly payments: PaymentsService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const closed = await this.metered.autoCheckoutSweep();
    const released = await this.metered.sweepAbandonedConfirmed();
    const { captured, cancelled } = await this.payments.reconcileStaleAuthorizations();
    if (closed || released || captured || cancelled) {
      this.logger.debug(
        `auto-checkout: ${closed} cerradas, ${released} abandonadas; pagos reconciliados ${captured} capturados / ${cancelled} anulados`,
      );
    }
  }
}
