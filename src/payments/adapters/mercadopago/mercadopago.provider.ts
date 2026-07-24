import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  AuthorizeParams,
  CaptureParams,
  CreateSellerLinkParams,
  OAuthExchangeParams,
  OAuthTokenResult,
  PaymentGatewayError,
  PaymentProviderPort,
  PaymentResult,
  PayoutParams,
  PayoutResult,
  RefundParams,
  TokenizeCardParams,
  VerifiedWebhook,
} from '../../ports/payment-provider.port';

const MP_API = 'https://api.mercadopago.com';
const MP_AUTH_URL = 'https://auth.mercadopago.com.ar/authorization';
const HTTP_TIMEOUT_MS = 15_000;

/**
 * Adaptador Mercado Pago (CLAUDE.md §3): ÚNICO lugar acoplado a MP. Modelo **marketplace /
 * split de pagos** sobre la **API de Pagos clásica** (`/v1/payments`), confirmada en sandbox:
 * autorizar con `capture:false` + `application_fee` (comisión 1:1) → capturar PARCIAL
 * (`transaction_amount` ≤ reservado) al completar. El pago se crea con el token OAuth del
 * VENDEDOR (collector); la plataforma cobra la comisión como `application_fee`.
 *
 * Se usa `fetch` crudo (no el SDK) para control total del split/captura parcial/OAuth y para
 * poder mockear en tests. `payment_method_id` se deriva del token/BIN, nunca se hardcodea.
 */
@Injectable()
export class MercadoPagoProvider implements PaymentProviderPort {
  private readonly logger = new Logger(MercadoPagoProvider.name);

  constructor(private readonly config: ConfigService) {}

  private get marketplaceToken(): string {
    return this.config.get<string>('mp.accessToken') ?? '';
  }
  private get clientId(): string {
    return this.config.get<string>('mp.clientId') ?? '';
  }
  private get clientSecret(): string {
    return this.config.get<string>('mp.clientSecret') ?? '';
  }
  private get webhookSecret(): string {
    return this.config.get<string>('mp.webhookSecret') ?? '';
  }

  // ------------------------------------------------------------ pagos

  async authorize(p: AuthorizeParams): Promise<PaymentResult> {
    const body: Record<string, unknown> = {
      transaction_amount: Number(p.amount),
      token: p.cardToken,
      installments: p.installments ?? 1,
      payer: { email: p.payerEmail },
      capture: false, // autorizar sin capturar (paso 1)
    };
    if (p.paymentMethodId) body.payment_method_id = p.paymentMethodId;
    if (p.applicationFee) body.application_fee = Number(p.applicationFee);
    if (p.description) body.description = p.description;
    const json = await this.request('POST', '/v1/payments', {
      token: p.sellerAccessToken,
      body,
      idempotencyKey: p.idempotencyKey,
    });
    return this.toResult(json);
  }

  async capture(p: CaptureParams): Promise<PaymentResult> {
    // Captura total o PARCIAL (transaction_amount menor al reservado).
    const body: Record<string, unknown> = { capture: true };
    if (p.amount) body.transaction_amount = Number(p.amount);
    const json = await this.request('PUT', `/v1/payments/${encodeURIComponent(p.gatewayPaymentId)}`, {
      token: p.sellerAccessToken,
      body,
      idempotencyKey: p.idempotencyKey,
    });
    return this.toResult(json);
  }

  async refund(p: RefundParams): Promise<PaymentResult> {
    const body = p.amount ? { amount: Number(p.amount) } : {};
    await this.request('POST', `/v1/payments/${encodeURIComponent(p.gatewayPaymentId)}/refunds`, {
      token: p.sellerAccessToken,
      body,
      idempotencyKey: p.idempotencyKey,
    });
    return { gatewayPaymentId: p.gatewayPaymentId, status: 'refunded' };
  }

  async getPayment(gatewayPaymentId: string, sellerAccessToken: string): Promise<PaymentResult> {
    const json = await this.request(
      'GET',
      `/v1/payments/${encodeURIComponent(gatewayPaymentId)}`,
      { token: sellerAccessToken },
    );
    return this.toResult(json);
  }

  async cancelAuthorization(
    gatewayPaymentId: string,
    sellerAccessToken: string,
  ): Promise<PaymentResult> {
    const json = await this.request('PUT', `/v1/payments/${encodeURIComponent(gatewayPaymentId)}`, {
      token: sellerAccessToken,
      body: { status: 'cancelled' },
    });
    return this.toResult(json);
  }

  async payout(p: PayoutParams): Promise<PayoutResult> {
    // MONEY-OUT plataforma→pro (Fase 2, rebate de alquiler). Se origina con el token de la cuenta
    // MP de la PLATAFORMA (account_money) hacia el collector del pro. Idempotente por X-Idempotency-Key
    // → una re-invocación con la misma clave devuelve el mismo money-out (la reconciliación reintenta
    // sin doble-pago). NOTA: el producto/endpoint exacto de money-out de MP DEBE validarse en sandbox
    // antes de encender REWARD_REDEMPTION_ENABLED (openRisk del diseño Fase 2); hasta entonces este
    // path no se ejecuta (el flag lo gatea) y la orquestación se prueba con el provider mockeado.
    const json = await this.request('POST', '/v1/money_transfers', {
      token: p.fromAccessToken,
      idempotencyKey: p.idempotencyKey,
      body: {
        amount: Number(p.amount),
        currency_id: p.currency,
        receiver: { collector_id: Number(p.toCollectorId) },
        external_reference: p.externalReference ?? p.idempotencyKey,
        ...(p.description ? { description: p.description } : {}),
      },
    });
    return this.toPayoutResult(json);
  }

  async tokenizeCard(
    p: TokenizeCardParams,
  ): Promise<{ gatewayCustomerId: string; cardToken: string }> {
    // Guarda la tarjeta (token efímero del SDK) en un customer para re-autorizar a futuro
    // (reservas > 7 días). El customer lo crea el servicio (necesita email); acá solo se ata.
    const json = await this.request(
      'POST',
      `/v1/customers/${encodeURIComponent(p.gatewayCustomerId)}/cards`,
      { token: this.marketplaceToken, body: { token: p.cardToken } },
    );
    return { gatewayCustomerId: p.gatewayCustomerId, cardToken: String(json.id) };
  }

  // ------------------------------------------------------------ OAuth vendedor

  async createSellerLink(p: CreateSellerLinkParams): Promise<{ url: string }> {
    const url = new URL(MP_AUTH_URL);
    url.searchParams.set('client_id', this.clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('platform_id', 'mp');
    url.searchParams.set('state', p.state);
    url.searchParams.set('redirect_uri', p.redirectUri);
    return { url: url.toString() };
  }

  async exchangeOAuthCode(p: OAuthExchangeParams): Promise<OAuthTokenResult> {
    const json = await this.request('POST', '/oauth/token', {
      body: {
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'authorization_code',
        code: p.code,
        redirect_uri: p.redirectUri,
      },
    });
    return this.toOAuthResult(json);
  }

  async refreshOAuthToken(refreshToken: string): Promise<OAuthTokenResult> {
    const json = await this.request('POST', '/oauth/token', {
      body: {
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      },
    });
    return this.toOAuthResult(json);
  }

  // ------------------------------------------------------------ webhooks

  verifyWebhook(
    headers: Record<string, string | undefined>,
    query: Record<string, string | undefined>,
  ): VerifiedWebhook {
    const secret = this.webhookSecret;
    const xSignature = headers['x-signature'];
    const xRequestId = headers['x-request-id'];
    const dataId = query['data.id'] ?? query['id'];
    if (!secret || !xSignature) {
      return { valid: false };
    }
    // x-signature: "ts=<epoch>,v1=<hmac hex>"
    const parsed: Record<string, string> = {};
    for (const kv of xSignature.split(',')) {
      const idx = kv.indexOf('=');
      if (idx > 0) parsed[kv.slice(0, idx).trim()] = kv.slice(idx + 1).trim();
    }
    const ts = parsed['ts'];
    const v1 = parsed['v1'];
    if (!ts || !v1) {
      return { valid: false };
    }
    // Manifest de MP (partes presentes en orden). data.id alfanumérico → minúsculas.
    let manifest = '';
    if (dataId) manifest += `id:${dataId.toLowerCase()};`;
    if (xRequestId) manifest += `request-id:${xRequestId};`;
    manifest += `ts:${ts};`;
    const computed = createHmac('sha256', secret).update(manifest).digest('hex');
    if (!this.safeEqualHex(computed, v1)) {
      return { valid: false };
    }
    return { valid: true, eventId: dataId, eventType: query['type'], resourceId: dataId };
  }

  // ------------------------------------------------------------ internals

  private async request(
    method: string,
    path: string,
    opts: { token?: string; body?: unknown; idempotencyKey?: string },
  ): Promise<Record<string, any>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    if (opts.idempotencyKey) headers['X-Idempotency-Key'] = opts.idempotencyKey;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`${MP_API}${path}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      throw new PaymentGatewayError(
        `MP ${method} ${path} falló (red/timeout): ${(e as Error).message}`,
        502,
        e,
      );
    } finally {
      clearTimeout(timer);
    }

    const text = await res.text();
    let json: Record<string, any> = {};
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }
    }
    if (!res.ok) {
      // No logueamos body de request (tokens/tarjeta); sí el status + causa de MP.
      this.logger.error(`MP ${method} ${path} → ${res.status}: ${json.message ?? ''}`);
      throw new PaymentGatewayError(json.message ?? `MP error ${res.status}`, res.status, json.cause);
    }
    return json;
  }

  private toResult(json: Record<string, any>): PaymentResult {
    return {
      gatewayPaymentId: String(json.id),
      status: this.mapStatus(String(json.status)),
      statusDetail: json.status_detail,
      raw: json,
    };
  }

  private mapStatus(status: string): PaymentResult['status'] {
    switch (status) {
      case 'authorized':
        return 'authorized';
      case 'approved':
        return 'captured';
      case 'cancelled':
        return 'cancelled';
      case 'refunded':
      case 'charged_back':
        return 'refunded';
      default:
        return 'rejected';
    }
  }

  private toPayoutResult(json: Record<string, any>): PayoutResult {
    return {
      gatewayPayoutId: String(json.id),
      status: this.mapPayoutStatus(String(json.status)),
      statusDetail: json.status_detail,
      raw: json,
    };
  }

  private mapPayoutStatus(status: string): PayoutResult['status'] {
    switch (status) {
      case 'approved':
      case 'completed':
      case 'released':
        return 'completed';
      case 'pending':
      case 'in_process':
      case 'processing':
        return 'processing';
      case 'rejected':
        return 'rejected';
      default:
        return 'failed';
    }
  }

  private toOAuthResult(json: Record<string, any>): OAuthTokenResult {
    return {
      collectorId: String(json.user_id),
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresInSeconds: Number(json.expires_in ?? 0),
    };
  }

  /** Comparación en tiempo constante de dos hex del mismo largo (evita timing leak). */
  private safeEqualHex(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }
    try {
      return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
    } catch {
      return false;
    }
  }
}
