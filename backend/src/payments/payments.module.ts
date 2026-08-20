import { Module } from '@nestjs/common';
import { ProRewardsModule } from '../pro-rewards/pro-rewards.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { MercadoPagoProvider } from './adapters/mercadopago/mercadopago.provider';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PAYMENT_PROVIDER } from './ports/payment-provider.port';
import { PaymentProviderFactory } from './provider.factory';
import { WebhooksController } from './webhooks.controller';

/**
 * Puerto/adaptador de pagos (CLAUDE.md §3). El token PAYMENT_PROVIDER resuelve a
 * MercadoPagoProvider por defecto; la factory permite elegir adaptador por `provider`.
 * Exporta PaymentsService para que booking autorice/capture en las transiciones del turno.
 */
@Module({
  imports: [ProRewardsModule, PromotionsModule],
  controllers: [PaymentsController, WebhooksController],
  providers: [
    MercadoPagoProvider,
    PaymentProviderFactory,
    PaymentsService,
    { provide: PAYMENT_PROVIDER, useExisting: MercadoPagoProvider },
  ],
  exports: [PAYMENT_PROVIDER, PaymentProviderFactory, PaymentsService],
})
export class PaymentsModule {}
