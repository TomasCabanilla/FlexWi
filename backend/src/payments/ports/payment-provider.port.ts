/**
 * Puerto de pasarela de pago (CLAUDE.md §3). El resto del sistema depende SOLO de
 * esta interfaz, nunca de Mercado Pago directamente. El campo `provider` en
 * Transaction/SavedPaymentMethod/PaymentSellerAccount indica qué adaptador usar.
 * Sumar MobbexProvider después no debe requerir reescribir nada.
 */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** Error de la pasarela (para que el servicio decida cómo marcar la Transaction). */
export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}

export interface AuthorizeParams {
  /** Token de tarjeta tokenizada (NUNCA el PAN). */
  cardToken: string;
  amount: string; // Decimal como string (nunca float)
  currency: string;
  /** Email del pagador (MP lo exige). */
  payerEmail: string;
  /**
   * Access token OAuth del VENDEDOR (profesional o dueño), descifrado por el caller. El pago
   * de marketplace se crea con el token del vendedor (es el collector); la plataforma es la
   * app que lo emitió por OAuth y recibe la comisión vía `applicationFee`.
   */
  sellerAccessToken: string;
  /** collectorId del vendedor (referencia/trazabilidad). */
  sellerCollectorId?: string;
  /** Comisión de plataforma como application_fee (split 1:1). Decimal string. */
  applicationFee?: string;
  /** payment_method_id (derivado del token/BIN; NO se hardcodea). */
  paymentMethodId?: string;
  installments?: number;
  idempotencyKey: string;
  description?: string;
}

export interface CaptureParams {
  gatewayPaymentId: string;
  sellerAccessToken: string;
  /** Monto a capturar (<= autorizado). Si se omite, captura el total. */
  amount?: string;
  idempotencyKey: string;
}

export interface RefundParams {
  gatewayPaymentId: string;
  sellerAccessToken: string;
  amount?: string; // refund parcial si se especifica
  idempotencyKey: string;
}

export interface TokenizeCardParams {
  /** Cliente en la pasarela al que se guarda la tarjeta. */
  gatewayCustomerId: string;
  cardToken: string; // token efímero del SDK/checkout del cliente
}

export interface CreateSellerLinkParams {
  redirectUri: string;
  state: string;
}

export interface OAuthExchangeParams {
  code: string;
  redirectUri: string;
}

export interface OAuthTokenResult {
  collectorId: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
}

export interface PaymentResult {
  gatewayPaymentId: string;
  status: 'authorized' | 'captured' | 'rejected' | 'cancelled' | 'refunded';
  statusDetail?: string;
  raw?: unknown;
}

export interface VerifiedWebhook {
  valid: boolean;
  eventId?: string;
  eventType?: string;
  resourceId?: string;
}

/**
 * Money-out: transferencia de dinero PROPIO de la plataforma hacia el collector de un vendedor
 * (Fase 2: rebate de alquiler plataforma→pro). NO es un refund (que devuelve desde el collector
 * original). Se origina con el token de la cuenta MP de la PLATAFORMA.
 */
export interface PayoutParams {
  /** Access token OAuth DESCIFRADO de la cuenta MP de la PLATAFORMA (la pagadora). */
  fromAccessToken: string;
  /** collectorId de la plataforma (trazabilidad). */
  fromCollectorId?: string;
  /** collectorId del destinatario (el PRO). */
  toCollectorId: string;
  amount: string; // Decimal string, nunca float
  currency: string; // 'ARS'
  /** Idempotencia dura: MP deduplica reintentos con la misma clave (`subsidy-payout-<bookingId>`). */
  idempotencyKey: string;
  description?: string;
  externalReference?: string;
}

export interface PayoutResult {
  gatewayPayoutId: string;
  status: 'completed' | 'processing' | 'failed' | 'rejected';
  statusDetail?: string;
  raw?: unknown;
}

export interface PaymentProviderPort {
  authorize(params: AuthorizeParams): Promise<PaymentResult>;
  capture(params: CaptureParams): Promise<PaymentResult>;
  refund(params: RefundParams): Promise<PaymentResult>;
  /** Lee el estado actual de un pago (para procesar webhooks). Usa el token del vendedor. */
  getPayment(gatewayPaymentId: string, sellerAccessToken: string): Promise<PaymentResult>;
  /** Anula una autorización sin capturar (libera los fondos reservados del cliente). */
  cancelAuthorization(gatewayPaymentId: string, sellerAccessToken: string): Promise<PaymentResult>;
  /**
   * Money-out plataforma→pro (Fase 2, rebate de alquiler). Idempotente por `idempotencyKey`: una
   * re-invocación con la misma clave devuelve el mismo payout (así la reconciliación reintenta sin
   * doble-pago tras un timeout ambiguo). Lanza `PaymentGatewayError` en fallo de transporte.
   */
  payout(params: PayoutParams): Promise<PayoutResult>;
  tokenizeCard(
    params: TokenizeCardParams,
  ): Promise<{ gatewayCustomerId: string; cardToken: string }>;
  /** URL de autorización OAuth para que el vendedor conecte su cuenta al marketplace. */
  createSellerLink(params: CreateSellerLinkParams): Promise<{ url: string }>;
  /** Intercambia el `code` del callback OAuth por el access/refresh token del vendedor. */
  exchangeOAuthCode(params: OAuthExchangeParams): Promise<OAuthTokenResult>;
  /** Renueva el token del vendedor (MP expira ~6 meses). */
  refreshOAuthToken(refreshToken: string): Promise<OAuthTokenResult>;
  /**
   * Verifica la firma del webhook (HMAC sobre el manifest `id;request-id;ts`). Usa los headers
   * (`x-signature`, `x-request-id`) y el query (`data.id`, `type`). NUNCA confiar en el body
   * parseado. El anti-replay definitivo es el dedup en PaymentWebhookEvent (§5).
   */
  verifyWebhook(
    headers: Record<string, string | undefined>,
    query: Record<string, string | undefined>,
  ): VerifiedWebhook;
}
