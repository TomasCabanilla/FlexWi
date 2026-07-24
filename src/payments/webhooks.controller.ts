import { Controller, Headers, HttpCode, Inject, Logger, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { PAYMENT_PROVIDER, PaymentProviderPort } from './ports/payment-provider.port';
import { PaymentsService } from './payments.service';

/**
 * Webhook de Mercado Pago (CLAUDE.md §4/§5). @Public (sin JWT). Flujo:
 *   1) verifyWebhook(headers, query) — firma HMAC; si falla, se descarta (200 igual, sin filtrar).
 *   2) INSERT-first en PaymentWebhookEvent (@@unique([provider, eventId])): si choca el unique
 *      (P2002) → DUPLICATE y se corta (dedup sin race, mismo patrón que la EXCLUDE de §5).
 *   3) Recién después se procesa: syncPaymentFromGateway(data.id) → actualiza la Transaction.
 * Siempre responde 200 para que MP no reintente por un error nuestro de procesamiento.
 */
@Controller('payments/webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProviderPort,
    private readonly payments: PaymentsService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('mercadopago')
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async handleMercadoPago(
    @Req() req: Request & { rawBody?: Buffer; body?: Record<string, any> },
    @Headers() headers: Record<string, string>,
    @Query() query: Record<string, string>,
  ): Promise<{ received: boolean }> {
    const body = (req.body ?? {}) as Record<string, any>;

    // 1) Firma
    const verified = this.provider.verifyWebhook(headers, query);
    if (!verified.valid) {
      this.logger.warn('Webhook MP con firma inválida — descartado');
      return { received: true };
    }

    // Ids: notificación (dedup) y recurso/pago (sync).
    const notificationId = query['id'] ?? (body.id != null ? String(body.id) : undefined);
    const resourceId = verified.resourceId ?? (body.data?.id != null ? String(body.data.id) : undefined);
    const eventType = verified.eventType ?? body.type ?? 'unknown';
    const dedupId = notificationId ?? resourceId;
    if (!dedupId) {
      return { received: true };
    }

    // 2) Dedup insert-first
    try {
      await this.prisma.paymentWebhookEvent.create({
        data: { provider: 'MERCADO_PAGO', eventId: dedupId, eventType, payload: body as Prisma.InputJsonValue },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { received: true }; // ya procesado
      }
      this.logger.error(`No se pudo registrar el webhook: ${e}`);
      return { received: true };
    }

    // 3) Procesar (best-effort)
    if (eventType === 'payment' && resourceId) {
      try {
        await this.payments.syncPaymentFromGateway(resourceId);
        await this.prisma.paymentWebhookEvent.updateMany({
          where: { provider: 'MERCADO_PAGO', eventId: dedupId },
          data: { status: 'PROCESSED', processedAt: new Date() },
        });
      } catch (e) {
        this.logger.error(`Fallo al procesar webhook de pago ${resourceId}: ${e}`);
        await this.prisma.paymentWebhookEvent.updateMany({
          where: { provider: 'MERCADO_PAGO', eventId: dedupId },
          data: { status: 'FAILED' },
        });
      }
    }
    return { received: true };
  }
}
