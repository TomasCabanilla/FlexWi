import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentsService } from '../payments/payments.service';

/**
 * Renovación del OAuth de Mercado Pago (Paso 5). El access token del vendedor expira ~6 meses;
 * este job renueva los que vencen en < 30 días (persiste access + refresh nuevos). No corre en
 * NODE_ENV=test (se prueba llamando al service).
 */
@Injectable()
export class RefreshMpTokenJob {
  private readonly logger = new Logger(RefreshMpTokenJob.name);

  constructor(private readonly payments: PaymentsService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async run(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const renewed = await this.payments.refreshExpiringSellers();
    if (renewed) {
      this.logger.debug(`refresh-mp-token: ${renewed} tokens de vendedor renovados`);
    }
  }
}
