import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { PaymentGatewayError } from '../../ports/payment-provider.port';
import { MercadoPagoProvider } from './mercadopago.provider';

const CONFIG: Record<string, string> = {
  'mp.accessToken': 'TEST-marketplace-token',
  'mp.clientId': 'client-123',
  'mp.clientSecret': 'secret-xyz',
  'mp.webhookSecret': 'whsec',
};

function makeProvider(): MercadoPagoProvider {
  const config = { get: (k: string) => CONFIG[k] } as unknown as ConfigService;
  return new MercadoPagoProvider(config);
}

function mockFetch(status: number, body: unknown) {
  const fn = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  });
  (global as unknown as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return fn;
}

function lastCall(fn: jest.Mock) {
  const [url, init] = fn.mock.calls[fn.mock.calls.length - 1];
  return { url: url as string, init: init as RequestInit, body: JSON.parse((init as RequestInit).body as string) };
}

describe('MercadoPagoProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('authorize: crea pago con capture:false + application_fee usando el token del vendedor', async () => {
    const fn = mockFetch(201, { id: 999, status: 'authorized', status_detail: 'pending_capture' });
    const provider = makeProvider();
    const res = await provider.authorize({
      cardToken: 'card-tok',
      amount: '2000.00',
      currency: 'ARS',
      payerEmail: 'buyer@test.com',
      sellerAccessToken: 'SELLER-TOKEN',
      applicationFee: '300.00',
      paymentMethodId: 'master',
      idempotencyKey: 'idem-1',
      description: 'Servicio',
    });
    expect(res.status).toBe('authorized');
    expect(res.gatewayPaymentId).toBe('999');

    const { url, init, body } = lastCall(fn);
    expect(url).toBe('https://api.mercadopago.com/v1/payments');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer SELLER-TOKEN');
    expect((init.headers as Record<string, string>)['X-Idempotency-Key']).toBe('idem-1');
    expect(body.capture).toBe(false);
    expect(body.application_fee).toBe(300);
    expect(body.transaction_amount).toBe(2000);
    expect(body.payer.email).toBe('buyer@test.com');
  });

  it('capture: PUT con captura PARCIAL (transaction_amount menor) → captured', async () => {
    const fn = mockFetch(200, { id: 999, status: 'approved', status_detail: 'accredited' });
    const provider = makeProvider();
    const res = await provider.capture({
      gatewayPaymentId: '999',
      sellerAccessToken: 'SELLER-TOKEN',
      amount: '1200.00',
      idempotencyKey: 'idem-cap',
    });
    expect(res.status).toBe('captured');
    const { url, init, body } = lastCall(fn);
    expect(url).toBe('https://api.mercadopago.com/v1/payments/999');
    expect(init.method).toBe('PUT');
    expect(body.capture).toBe(true);
    expect(body.transaction_amount).toBe(1200);
  });

  it('refund: POST /refunds → refunded', async () => {
    const fn = mockFetch(201, { id: 555, status: 'approved' });
    const provider = makeProvider();
    const res = await provider.refund({
      gatewayPaymentId: '999',
      sellerAccessToken: 'SELLER-TOKEN',
      amount: '500.00',
      idempotencyKey: 'idem-ref',
    });
    expect(res.status).toBe('refunded');
    expect(lastCall(fn).url).toBe('https://api.mercadopago.com/v1/payments/999/refunds');
    expect(lastCall(fn).body.amount).toBe(500);
  });

  it('createSellerLink: arma la URL OAuth con client_id, state y redirect_uri', async () => {
    const provider = makeProvider();
    const { url } = await provider.createSellerLink({
      redirectUri: 'https://back/payments/oauth/callback',
      state: 'st-123',
    });
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://auth.mercadopago.com.ar/authorization');
    expect(u.searchParams.get('client_id')).toBe('client-123');
    expect(u.searchParams.get('response_type')).toBe('code');
    expect(u.searchParams.get('state')).toBe('st-123');
    expect(u.searchParams.get('redirect_uri')).toBe('https://back/payments/oauth/callback');
  });

  it('exchangeOAuthCode: intercambia code por access/refresh token del vendedor', async () => {
    const fn = mockFetch(200, {
      access_token: 'SELLER-AT',
      refresh_token: 'SELLER-RT',
      user_id: 12345,
      expires_in: 15552000,
    });
    const provider = makeProvider();
    const res = await provider.exchangeOAuthCode({ code: 'the-code', redirectUri: 'https://back/cb' });
    expect(res).toEqual({
      collectorId: '12345',
      accessToken: 'SELLER-AT',
      refreshToken: 'SELLER-RT',
      expiresInSeconds: 15552000,
    });
    const { url, body } = lastCall(fn);
    expect(url).toBe('https://api.mercadopago.com/oauth/token');
    expect(body.grant_type).toBe('authorization_code');
    expect(body.client_secret).toBe('secret-xyz');
  });

  it('verifyWebhook: firma HMAC válida → valid=true; alterada → false; sin firma → false', () => {
    const provider = makeProvider();
    const ts = '1700000000';
    const dataId = 'abc123';
    const xRequestId = 'req-xyz';
    const manifest = `id:${dataId.toLowerCase()};request-id:${xRequestId};ts:${ts};`;
    const v1 = createHmac('sha256', 'whsec').update(manifest).digest('hex');

    const okHeaders = { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': xRequestId };
    const query = { 'data.id': dataId, type: 'payment' };
    const ok = provider.verifyWebhook(okHeaders, query);
    expect(ok.valid).toBe(true);
    expect(ok.eventId).toBe(dataId);
    expect(ok.eventType).toBe('payment');

    // firma alterada
    const badHeaders = { 'x-signature': `ts=${ts},v1=${'0'.repeat(64)}`, 'x-request-id': xRequestId };
    expect(provider.verifyWebhook(badHeaders, query).valid).toBe(false);

    // sin header de firma
    expect(provider.verifyWebhook({}, query).valid).toBe(false);
  });

  it('errores de MP se propagan como PaymentGatewayError', async () => {
    mockFetch(400, { message: 'Invalid payment_method_id', error: 'bad_request', cause: [{ code: 2001 }] });
    const provider = makeProvider();
    await expect(
      provider.authorize({
        cardToken: 'card',
        amount: '100.00',
        currency: 'ARS',
        payerEmail: 'b@test.com',
        sellerAccessToken: 'T',
        idempotencyKey: 'i',
      }),
    ).rejects.toBeInstanceOf(PaymentGatewayError);
  });

  it('payout: money-out plataforma→pro con el token de la plataforma + idempotencyKey; mapea status', async () => {
    const fn = mockFetch(201, { id: 5555, status: 'approved' });
    const provider = makeProvider();
    const res = await provider.payout({
      fromAccessToken: 'PLATFORM-TOKEN',
      fromCollectorId: 'plat-1',
      toCollectorId: '778899',
      amount: '500.00',
      currency: 'ARS',
      idempotencyKey: 'subsidy-payout-book-1',
      description: 'Rebate',
    });
    expect(res.status).toBe('completed'); // approved → completed
    expect(res.gatewayPayoutId).toBe('5555');

    const { url, init, body } = lastCall(fn);
    expect(url).toBe('https://api.mercadopago.com/v1/money_transfers');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer PLATFORM-TOKEN');
    expect((init.headers as Record<string, string>)['X-Idempotency-Key']).toBe('subsidy-payout-book-1');
    expect(body.amount).toBe(500);
    expect(body.receiver.collector_id).toBe(778899);
  });

  it('payout: status pending → processing; rejected → rejected', async () => {
    const provider = makeProvider();
    mockFetch(201, { id: 1, status: 'pending' });
    expect((await provider.payout(payoutParams())).status).toBe('processing');
    mockFetch(201, { id: 2, status: 'rejected' });
    expect((await provider.payout(payoutParams())).status).toBe('rejected');
  });
});

function payoutParams() {
  return {
    fromAccessToken: 'PLATFORM-TOKEN',
    toCollectorId: '1',
    amount: '10.00',
    currency: 'ARS',
    idempotencyKey: 'k',
  };
}
