import { Injectable } from '@nestjs/common';
import { PaymentProvider } from '@prisma/client';
import { MercadoPagoProvider } from './adapters/mercadopago/mercadopago.provider';
import { PaymentProviderPort } from './ports/payment-provider.port';

/**
 * Resuelve el adaptador según el enum `provider` de Transaction/SellerAccount/etc.
 * Hoy solo Mercado Pago; cuando se sume MobbexProvider se registra acá sin tocar
 * el resto del sistema (CLAUDE.md §3).
 */
@Injectable()
export class PaymentProviderFactory {
  constructor(private readonly mercadoPago: MercadoPagoProvider) {}

  forProvider(provider: PaymentProvider): PaymentProviderPort {
    switch (provider) {
      case PaymentProvider.MERCADO_PAGO:
        return this.mercadoPago;
      // case PaymentProvider.MOBBEX: return this.mobbex; // futuro
      default:
        throw new Error(`Proveedor de pago no soportado: ${provider}`);
    }
  }
}
