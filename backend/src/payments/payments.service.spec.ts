import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Decimal } from 'decimal.js';
import { AuditService } from '../common/audit/audit.service';
import { EncryptionService } from '../crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentProviderPort } from './ports/payment-provider.port';
import { PaymentsService } from './payments.service';

const CONFIG: Record<string, unknown> = {
  authTokenPepper: 'pepper-de-al-menos-32-caracteres-larga',
  'app.baseUrl': 'https://back',
  'mp.platformFeeDefault': 0.15,
  rentalPlatformFeeRate: 0,
  'gamification.maxGivebackRatio': 0.5,
  'proRewards.redemptionEnabled': true,
  'proRewards.perRedemptionCapPct': 0.5,
  'proRewards.minSubsidyAmount': '1.00',
  'mp.platformUserId': 'platform-user',
};

function build() {
  const db: any = {
    transaction: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    paymentSellerAccount: { findUnique: jest.fn(), upsert: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    professionalProfile: { findUnique: jest.fn() },
    rewardRedemption: { findUnique: jest.fn(), updateMany: jest.fn() },
    ledgerEntry: { create: jest.fn() },
    appointment: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    spaceBooking: { findUnique: jest.fn() },
    noShowPenalty: { create: jest.fn() },
    user: { findUnique: jest.fn() },
  };
  db.$transaction = jest.fn((cb: any) => cb(db));
  const provider: jest.Mocked<PaymentProviderPort> = {
    authorize: jest.fn(),
    capture: jest.fn(),
    refund: jest.fn(),
    getPayment: jest.fn(),
    cancelAuthorization: jest.fn(),
    payout: jest.fn(),
    tokenizeCard: jest.fn(),
    createSellerLink: jest.fn(),
    exchangeOAuthCode: jest.fn(),
    refreshOAuthToken: jest.fn(),
    verifyWebhook: jest.fn(),
  } as any;
  const encryption = {
    encrypt: (s: string) => `enc(${s})`,
    decrypt: (s: string) => s.replace(/^enc\(/, '').replace(/\)$/, ''),
  } as unknown as EncryptionService;
  const config = { get: (k: string) => CONFIG[k] } as unknown as ConfigService;
  const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  const proRewards = {
    accrueFromServiceCapture: jest.fn().mockResolvedValue(undefined),
    clawbackFromServiceRefund: jest.fn().mockResolvedValue(undefined),
    reserveRentalCredits: jest.fn(),
    restoreRentalCredits: jest.fn().mockResolvedValue(undefined),
  } as any;
  const promotions = {
    resolveProPromo: jest.fn().mockResolvedValue(null),
    reserveProPromo: jest.fn(),
    releaseProPromo: jest.fn().mockResolvedValue(undefined),
    resolveRentalPromo: jest.fn().mockResolvedValue(null),
    reserveRentalRedemption: jest.fn(),
  } as any;
  const service = new PaymentsService(
    db as PrismaService,
    provider,
    encryption,
    config,
    audit,
    proRewards,
    promotions,
  );
  return { service, db, provider, proRewards, promotions };
}

const LINKED = { status: 'LINKED', collectorId: 'col-1', accessToken: 'enc(SELLER-TOKEN)' };

describe('PaymentsService', () => {
  it('authorizeAppointmentService: calcula la comisión y autoriza con el token del vendedor', async () => {
    const { service, db, provider } = build();
    db.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      totalAmount: '5000.00',
      clientId: 'c1',
      client: { userId: 'client-user' },
      professional: { userId: 'pro-user', commissionRate: '0.15' },
    });
    db.transaction.findUnique.mockResolvedValue(null); // no idempotente previo
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx-1', status: 'PENDING' });
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '999', status: 'authorized' });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'AUTHORIZED', gatewayPaymentId: '999' });

    const res = await service.authorizeAppointmentService('appt-1', 'card-tok', 'buyer@x.com');
    expect(res.status).toBe('AUTHORIZED');
    const call = provider.authorize.mock.calls[0][0];
    expect(call.amount).toBe('5000.00');
    expect(call.applicationFee).toBe('750.00'); // 5000 * 0.15
    expect(call.sellerAccessToken).toBe('SELLER-TOKEN'); // descifrado
    expect(call.cardToken).toBe('card-tok');
  });

  it('descuento de fidelidad: baja el bruto Y el fee, ACOTADO a maxGiveback×comisión (rentabilidad)', async () => {
    const { service, db, provider } = build();
    db.appointment.findUnique.mockResolvedValue({
      id: 'appt-1', totalAmount: '5000.00', clientId: 'c1',
      client: { userId: 'client-user' }, professional: { userId: 'pro-user', commissionRate: '0.15' },
    });
    // Recompensa de ARS 1000, pero la regla de rentabilidad la ACOTA a 375 (50% de la comisión 750).
    db.rewardRedemption.findUnique.mockResolvedValue({
      clientId: 'c1', usedAt: null, expiresAt: null,
      reward: { rewardType: 'DISCOUNT_FIXED', discountPct: null, value: '1000.00' },
    });
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx-1', status: 'PENDING' });
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '999', status: 'authorized' });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'AUTHORIZED' });

    await service.authorizeAppointmentService('appt-1', 'card', 'buyer@x.com', 'redemption-1');
    const call = provider.authorize.mock.calls[0][0];
    // descuento aplicado = min(1000, 5000, 0.5×750 = 375) = 375
    expect(call.amount).toBe('4625.00'); // 5000 - 375: el cliente paga menos
    expect(call.applicationFee).toBe('375.00'); // 750 - 375: comisión reducida (net take ≥ 7,5%)
    expect(db.rewardRedemption.updateMany).toHaveBeenCalled(); // redención marcada usada
  });

  it('authorize idempotente: si ya existe la Transaction por idempotencyKey, la devuelve sin re-cobrar', async () => {
    const { service, db, provider } = build();
    db.appointment.findUnique.mockResolvedValue({
      id: 'appt-1', totalAmount: '5000.00', clientId: 'c1',
      client: { userId: 'cu' }, professional: { userId: 'pu', commissionRate: '0.15' },
    });
    db.transaction.findUnique.mockResolvedValue({ id: 'tx-existing', status: 'AUTHORIZED' });
    const res = await service.authorizeAppointmentService('appt-1', 'tok', 'e@x.com');
    expect(res.id).toBe('tx-existing');
    expect(provider.authorize).not.toHaveBeenCalled();
  });

  it('authorize rechazado: marca la Transaction REJECTED y lanza', async () => {
    const { service, db, provider } = build();
    db.appointment.findUnique.mockResolvedValue({
      id: 'a', totalAmount: '1000.00', clientId: 'c',
      client: { userId: 'cu' }, professional: { userId: 'pu', commissionRate: '0.15' },
    });
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx', status: 'PENDING' });
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '1', status: 'rejected', statusDetail: 'cc_rejected' });
    db.transaction.update.mockResolvedValue({ id: 'tx', status: 'REJECTED' });
    await expect(service.authorizeAppointmentService('a', 'tok', 'e@x.com')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('authorize sin cuenta de vendedor conectada → BadRequest', async () => {
    const { service, db } = build();
    db.appointment.findUnique.mockResolvedValue({
      id: 'a', totalAmount: '1000.00', clientId: 'c',
      client: { userId: 'cu' }, professional: { userId: 'pu', commissionRate: '0.15' },
    });
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(null); // no linked
    await expect(service.authorizeAppointmentService('a', 'tok', 'e@x.com')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('captureAppointmentService: captura y escribe el ledger (neto = bruto − comisión − fee)', async () => {
    const { service, db, provider } = build();
    db.transaction.findFirst.mockResolvedValue({
      id: 'tx-1', type: 'SERVICE_PAYMENT', status: 'AUTHORIZED', gatewayPaymentId: '999',
      grossAmount: '5000.00', platformFeeAmount: '750.00', appointmentId: 'appt-1', spaceBookingId: null, payerUserId: 'client-user',
    });
    db.appointment.findUnique.mockResolvedValue({ professional: { userId: 'pro-user' } });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.capture.mockResolvedValue({ gatewayPaymentId: '999', status: 'captured', raw: { fee_details: [{ amount: 150 }] } });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'CAPTURED' });

    await service.captureAppointmentService('appt-1');
    expect(provider.capture).toHaveBeenCalled();
    const ledgerCalls = db.ledgerEntry.create.mock.calls.map((c: any[]) => c[0].data);
    const income = ledgerCalls.find((d: any) => d.entryType === 'SERVICE_INCOME');
    const commission = ledgerCalls.find((d: any) => d.entryType === 'PLATFORM_COMMISSION');
    expect(income.amount).toBe('4100.00'); // 5000 - 750 - 150
    expect(commission.amount).toBe('-750.00');
  });

  it('captureNoShowPenalty: captura parcial la penalidad (acotada al autorizado)', async () => {
    const { service, db, provider } = build();
    db.transaction.findFirst.mockResolvedValue({
      id: 'tx-1', type: 'SERVICE_PAYMENT', status: 'AUTHORIZED', gatewayPaymentId: '999',
      grossAmount: '5000.00', platformFeeAmount: '0.00', appointmentId: 'appt-1', spaceBookingId: null, payerUserId: 'cu',
    });
    db.appointment.findUnique.mockResolvedValue({ professional: { userId: 'pro-user' } });
    db.appointment.findUniqueOrThrow.mockResolvedValue({ clientId: 'client-1' });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.capture.mockResolvedValue({ gatewayPaymentId: '999', status: 'captured', raw: {} });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'CAPTURED' });

    await service.captureNoShowPenalty('appt-1', '800.00');
    expect(provider.capture.mock.calls[0][0].amount).toBe('800.00');
    expect(db.noShowPenalty.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amount: '800.00', clientId: 'client-1' }) }),
    );
  });

  it('OAuth: state firmado round-trip → guarda tokens CIFRADOS; state alterado → Forbidden', async () => {
    const { service, db, provider } = build();
    provider.createSellerLink.mockResolvedValue({ url: 'https://auth?...' });
    await service.createOnboardingLink('user-42');
    const state = provider.createSellerLink.mock.calls[0][0].state;

    provider.exchangeOAuthCode.mockResolvedValue({
      collectorId: 'col-9', accessToken: 'SELLER-AT', refreshToken: 'SELLER-RT', expiresInSeconds: 15552000,
    });
    await service.handleOAuthCallback('the-code', state);
    const upsert = db.paymentSellerAccount.upsert.mock.calls[0][0];
    expect(upsert.create.accessToken).toBe('enc(SELLER-AT)'); // cifrado en reposo
    expect(upsert.create.refreshToken).toBe('enc(SELLER-RT)');
    expect(upsert.create.status).toBe('LINKED');

    await expect(service.handleOAuthCallback('code', state + 'tampered')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('syncPaymentFromGateway: actualiza la Transaction con el estado real del pago', async () => {
    const { service, db, provider } = build();
    db.transaction.findFirst.mockResolvedValue({
      id: 'tx-1', type: 'SERVICE_PAYMENT', status: 'AUTHORIZED', gatewayPaymentId: '999', appointmentId: 'a', spaceBookingId: null,
    });
    db.appointment.findUnique.mockResolvedValue({ professional: { userId: 'pu' } });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.getPayment.mockResolvedValue({ gatewayPaymentId: '999', status: 'captured' });
    await service.syncPaymentFromGateway('999');
    expect(db.transaction.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CAPTURED' } }));
  });

  it('captura PARCIAL prorratea la comisión (no cobra el fee del bloque completo)', async () => {
    const { service, db, provider } = build();
    db.transaction.findFirst.mockResolvedValue({
      id: 'tx-r', type: 'SPACE_RENTAL', status: 'AUTHORIZED', gatewayPaymentId: '77',
      grossAmount: '1000.00', platformFeeAmount: '100.00', appointmentId: null, spaceBookingId: 'bk-1', payerUserId: 'pro-user',
    });
    db.spaceBooking.findUnique.mockResolvedValue({ space: { venue: { owner: { userId: 'owner-user' } } } });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.capture.mockResolvedValue({ gatewayPaymentId: '77', status: 'captured', raw: {} });
    db.transaction.update.mockResolvedValue({ id: 'tx-r', status: 'CAPTURED' });

    await service.captureRental('bk-1', '500.00'); // captura la mitad
    const ledger = db.ledgerEntry.create.mock.calls.map((c: any[]) => c[0].data);
    const income = ledger.find((d: any) => d.entryType === 'RENTAL_INCOME');
    // fee prorrateado = 100 * 500/1000 = 50 → net = 500 - 50 = 450
    expect(income.amount).toBe('450.00');
  });

  it('syncPaymentFromGateway NO regresa un estado terminal de refund (PARTIALLY_REFUNDED)', async () => {
    const { service, db, provider } = build();
    db.transaction.findFirst.mockResolvedValue({
      id: 'tx-1', type: 'SERVICE_PAYMENT', status: 'PARTIALLY_REFUNDED', gatewayPaymentId: '999', appointmentId: 'a', spaceBookingId: null,
    });
    db.appointment.findUnique.mockResolvedValue({ professional: { userId: 'pu' } });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.getPayment.mockResolvedValue({ gatewayPaymentId: '999', status: 'captured' }); // MP: 'approved'
    await service.syncPaymentFromGateway('999');
    expect(db.transaction.update).not.toHaveBeenCalled(); // no pisa el refund
  });

  it('reconcileStaleAuthorizations: captura las COMPLETED y anula las NO_SHOW', async () => {
    const { service, db, provider } = build();
    db.transaction.findMany.mockResolvedValue([
      { id: 'tx-done', type: 'SERVICE_PAYMENT', status: 'AUTHORIZED', gatewayPaymentId: '1', grossAmount: '1000.00', platformFeeAmount: '0.00', appointmentId: 'a1', spaceBookingId: null, appointment: { status: 'COMPLETED' }, spaceBooking: null },
      { id: 'tx-noshow', type: 'SERVICE_PAYMENT', status: 'AUTHORIZED', gatewayPaymentId: '2', grossAmount: '1000.00', appointmentId: 'a2', spaceBookingId: null, appointment: { status: 'NO_SHOW' }, spaceBooking: null },
    ]);
    // sellerUserIdForTx / cancelAuthorization paths
    db.appointment.findUnique.mockResolvedValue({ professional: { userId: 'pu' } });
    db.transaction.findUnique.mockResolvedValue({ id: 'tx-noshow', status: 'AUTHORIZED', gatewayPaymentId: '2', type: 'SERVICE_PAYMENT', appointmentId: 'a2', spaceBookingId: null });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.capture.mockResolvedValue({ gatewayPaymentId: '1', status: 'captured', raw: {} });
    provider.cancelAuthorization.mockResolvedValue({ gatewayPaymentId: '2', status: 'cancelled' });
    db.transaction.update.mockResolvedValue({ id: 'x', status: 'CAPTURED' });

    const res = await service.reconcileStaleAuthorizations();
    expect(res.captured).toBe(1);
    expect(res.cancelled).toBe(1);
    expect(provider.capture).toHaveBeenCalledTimes(1);
    expect(provider.cancelAuthorization).toHaveBeenCalledTimes(1);
  });
});

describe('PaymentsService.subsidizeRentalIfEligible (Fase 2)', () => {
  const setupEligible = (db: any, proRewards: any, opts: { balance?: string; consumed?: string } = {}) => {
    db.transaction.findFirst.mockResolvedValue({ id: 'rent-1', grossAmount: '2000.00' });
    db.transaction.findUnique.mockResolvedValue(null); // sin subsidio previo
    db.spaceBooking.findUnique.mockResolvedValue({
      professional: { id: 'pro-1', userId: 'pro-user', rentalCreditBalance: opts.balance ?? '500.00' },
    });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'sub-1' });
    proRewards.reserveRentalCredits.mockResolvedValue(new Decimal(opts.consumed ?? '500.00'));
  };

  it('paga el rebate al pro y confirma: payout completed → CAPTURED + par de asientos (dueño intacto)', async () => {
    const { service, db, provider, proRewards } = build();
    setupEligible(db, proRewards);
    provider.payout.mockResolvedValue({ gatewayPayoutId: 'po-1', status: 'completed' });

    await service.subsidizeRentalIfEligible('book-1');

    // Reservó min(balance 500, 50%×2000=1000) = 500 créditos.
    expect(proRewards.reserveRentalCredits).toHaveBeenCalledWith(
      'pro-1', expect.anything(), 'sub-1', 'book-1', expect.anything(),
    );
    // Nunca capturó/refund/cancel sobre la tx del alquiler (dueño intacto).
    expect(provider.capture).not.toHaveBeenCalled();
    expect(provider.refund).not.toHaveBeenCalled();
    // Payout plataforma→pro por lo consumido, idempotencyKey del booking.
    expect(provider.payout).toHaveBeenCalledWith(
      expect.objectContaining({ amount: '500.00', idempotencyKey: 'subsidy-payout-book-1' }),
    );
    // Confirmación: CAS PENDING→CAPTURED + par de asientos.
    expect(db.transaction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sub-1', status: 'PENDING' } }),
    );
    const entries = db.ledgerEntry.create.mock.calls.map((c: any) => c[0].data.entryType);
    expect(entries).toEqual(
      expect.arrayContaining(['RENTAL_SUBSIDY_EXPENSE', 'RENTAL_SUBSIDY_CREDIT']),
    );
    expect(proRewards.restoreRentalCredits).not.toHaveBeenCalled();
  });

  it('fail-closed: payout rejected → rollback + restitución de créditos; sin asientos de confirmación', async () => {
    const { service, db, provider, proRewards } = build();
    setupEligible(db, proRewards);
    provider.payout.mockResolvedValue({ gatewayPayoutId: 'po-1', status: 'rejected' });
    db.transaction.findUnique.mockReset();
    db.transaction.findUnique
      .mockResolvedValueOnce(null) // check de subsidio previo en subsidize
      .mockResolvedValueOnce({ status: 'PENDING', grossAmount: '500.00', beneficiaryUserId: 'pro-user', spaceBookingId: 'book-1' }); // dentro de rollback
    db.professionalProfile.findUnique.mockResolvedValue({ id: 'pro-1' });

    await service.subsidizeRentalIfEligible('book-1');

    expect(proRewards.restoreRentalCredits).toHaveBeenCalled();
    expect(db.ledgerEntry.create).not.toHaveBeenCalled(); // no confirmó
  });

  it('payout lanza (timeout) → queda PENDING: ni confirma ni restituye (lo cierra la reconciliación)', async () => {
    const { service, db, provider, proRewards } = build();
    setupEligible(db, proRewards);
    provider.payout.mockRejectedValue(new Error('network timeout'));
    await service.subsidizeRentalIfEligible('book-1');
    expect(db.ledgerEntry.create).not.toHaveBeenCalled();
    expect(proRewards.restoreRentalCredits).not.toHaveBeenCalled();
  });

  it('gate: redención apagada → no-op', async () => {
    CONFIG['proRewards.redemptionEnabled'] = false;
    const { service, db, provider } = build();
    await service.subsidizeRentalIfEligible('book-1');
    CONFIG['proRewards.redemptionEnabled'] = true;
    expect(db.transaction.findFirst).not.toHaveBeenCalled();
    expect(provider.payout).not.toHaveBeenCalled();
  });

  it('gate fail-closed: cuenta MP de plataforma/pro no LINKED → no reserva ni paga', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findFirst.mockResolvedValue({ id: 'rent-1', grossAmount: '2000.00' });
    db.transaction.findUnique.mockResolvedValue(null);
    db.spaceBooking.findUnique.mockResolvedValue({
      professional: { id: 'pro-1', userId: 'pro-user', rentalCreditBalance: '500.00' },
    });
    db.paymentSellerAccount.findUnique.mockResolvedValue(null); // ninguna cuenta LINKED
    await service.subsidizeRentalIfEligible('book-1');
    expect(proRewards.reserveRentalCredits).not.toHaveBeenCalled();
    expect(provider.payout).not.toHaveBeenCalled();
  });

  it('idempotente: si ya existe el subsidio → no re-consume ni re-paga', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findFirst.mockResolvedValue({ id: 'rent-1', grossAmount: '2000.00' });
    db.transaction.findUnique.mockResolvedValue({ id: 'sub-existing' });
    await service.subsidizeRentalIfEligible('book-1');
    expect(proRewards.reserveRentalCredits).not.toHaveBeenCalled();
    expect(provider.payout).not.toHaveBeenCalled();
  });

  it('balance 0 → no-op', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findFirst.mockResolvedValue({ id: 'rent-1', grossAmount: '2000.00' });
    db.transaction.findUnique.mockResolvedValue(null);
    db.spaceBooking.findUnique.mockResolvedValue({
      professional: { id: 'pro-1', userId: 'pro-user', rentalCreditBalance: '0.00' },
    });
    await service.subsidizeRentalIfEligible('book-1');
    expect(proRewards.reserveRentalCredits).not.toHaveBeenCalled();
    expect(provider.payout).not.toHaveBeenCalled();
  });

  it('reconcileStaleSubsidies: re-invoca payout (misma key) y confirma los completed', async () => {
    const { service, db, provider } = build();
    db.transaction.findMany.mockResolvedValue([
      { id: 'sub-1', spaceBookingId: 'book-1', grossAmount: '500.00', payerUserId: 'platform-user', beneficiaryUserId: 'pro-user' },
    ]);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.payout.mockResolvedValue({ gatewayPayoutId: 'po-9', status: 'completed' });
    const n = await service.reconcileStaleSubsidies();
    expect(provider.payout).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'subsidy-payout-book-1' }),
    );
    expect(n).toBe(1);
  });

  it('refund de alquiler subsidiado ya CAPTURED → flag admin (no restituye créditos)', async () => {
    const { service, db, proRewards } = build();
    db.transaction.findUnique.mockResolvedValue({ id: 'sub-1', status: 'CAPTURED', grossAmount: '500.00' });
    await service.handleRentalRefundSubsidy('book-1');
    expect(proRewards.restoreRentalCredits).not.toHaveBeenCalled();
  });
});

describe('PaymentsService — durabilidad/refund de subsidios (fixes review Fase 2)', () => {
  it('dead-letter: un subsidio PENDING irrecuperable (>3d, payout lanza) → restituye créditos (fail-closed)', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findMany.mockResolvedValue([
      {
        id: 'sub-old',
        spaceBookingId: 'book-1',
        grossAmount: '500.00',
        payerUserId: 'platform-user',
        beneficiaryUserId: 'pro-user',
        createdAt: new Date(Date.now() - 4 * 86_400_000), // > 3 días → dead-letter
      },
    ]);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.payout.mockRejectedValue(new Error('token muerto')); // payout irrecuperable
    // rollbackSubsidy interno:
    db.transaction.findUnique.mockResolvedValue({
      status: 'PENDING', grossAmount: '500.00', beneficiaryUserId: 'pro-user', spaceBookingId: 'book-1',
    });
    db.professionalProfile.findUnique.mockResolvedValue({ id: 'pro-1' });

    const n = await service.reconcileStaleSubsidies();
    expect(proRewards.restoreRentalCredits).toHaveBeenCalled(); // créditos devueltos al pro
    expect(n).toBe(1);
  });

  it('subsidio PENDING joven que sigue impago (payout lanza) → NO se dead-lettea, se reintenta', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findMany.mockResolvedValue([
      {
        id: 'sub-young', spaceBookingId: 'book-1', grossAmount: '500.00',
        payerUserId: 'platform-user', beneficiaryUserId: 'pro-user',
        createdAt: new Date(Date.now() - 60_000), // reciente
      },
    ]);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.payout.mockRejectedValue(new Error('timeout transitorio'));
    const n = await service.reconcileStaleSubsidies();
    expect(proRewards.restoreRentalCredits).not.toHaveBeenCalled(); // se deja para reintentar
    expect(n).toBe(0);
  });

  it('refund de alquiler con subsidio PENDING: resuelve el payout real; rejected → rollback + restitución', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findUnique
      .mockResolvedValueOnce({
        id: 'sub-1', status: 'PENDING', grossAmount: '500.00', spaceBookingId: 'book-1',
        payerUserId: 'platform-user', beneficiaryUserId: 'pro-user',
      }) // handleRentalRefundSubsidy lee el subsidio
      .mockResolvedValueOnce({
        status: 'PENDING', grossAmount: '500.00', beneficiaryUserId: 'pro-user', spaceBookingId: 'book-1',
      }); // rollbackSubsidy re-lee
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.payout.mockResolvedValue({ gatewayPayoutId: 'po', status: 'rejected' });
    db.professionalProfile.findUnique.mockResolvedValue({ id: 'pro-1' });

    await service.handleRentalRefundSubsidy('book-1');
    // NO se asumió "PENDING = no pagado": se consultó el payout (rejected) y recién ahí se restituyó.
    expect(provider.payout).toHaveBeenCalled();
    expect(proRewards.restoreRentalCredits).toHaveBeenCalled();
  });

  it('refund de alquiler con subsidio PENDING cuyo payout SÍ se pagó (completed) → NO restituye, flag orphan', async () => {
    const { service, db, provider, proRewards } = build();
    db.transaction.findUnique.mockResolvedValue({
      id: 'sub-1', status: 'PENDING', grossAmount: '500.00', spaceBookingId: 'book-1',
      payerUserId: 'platform-user', beneficiaryUserId: 'pro-user',
    });
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    provider.payout.mockResolvedValue({ gatewayPayoutId: 'po', status: 'completed' });

    await service.handleRentalRefundSubsidy('book-1');
    expect(proRewards.restoreRentalCredits).not.toHaveBeenCalled(); // sin doble beneficio
  });
});

describe('PaymentsService — promo del profesional (pro-funded)', () => {
  const appt = {
    id: 'appt-1', totalAmount: '5000.00', clientId: 'c1',
    client: { userId: 'client-user' }, professional: { userId: 'pro-user', commissionRate: '0.15' },
  };

  it('promo del pro: baja la base; la comisión se calcula sobre el precio CON descuento (decisión B)', async () => {
    const { service, db, provider, promotions } = build();
    db.appointment.findUnique.mockResolvedValue(appt);
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx-1', status: 'PENDING' });
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '9', status: 'authorized' });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'AUTHORIZED' });
    promotions.resolveProPromo.mockResolvedValue({ promotionId: 'promo-1', discount: new Decimal('1000.00'), title: 'X' });
    promotions.reserveProPromo.mockResolvedValue(new Decimal('1000.00')); // reservada OK

    await service.authorizeAppointmentService('appt-1', 'card', 'buyer@x.com', undefined, 'CODE20');

    const call = provider.authorize.mock.calls[0][0];
    expect(call.amount).toBe('4000.00'); // 5000 - 1000: el cliente paga menos
    expect(call.applicationFee).toBe('600.00'); // 0.15 × 4000 (NO 750): comisión sobre el precio con descuento
    expect(promotions.reserveProPromo).toHaveBeenCalledWith('promo-1', 'appt-1', expect.anything());
  });

  it('promo del pro con tope AGOTADO (reserve → null): NO aplica descuento, cobra el precio pleno', async () => {
    const { service, db, provider, promotions } = build();
    db.appointment.findUnique.mockResolvedValue(appt);
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx-1', status: 'PENDING' });
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '9', status: 'authorized' });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'AUTHORIZED' });
    promotions.resolveProPromo.mockResolvedValue({ promotionId: 'promo-1', discount: new Decimal('1000.00'), title: 'X' });
    promotions.reserveProPromo.mockResolvedValue(null); // tope alcanzado bajo lock

    await service.authorizeAppointmentService('appt-1', 'card', 'buyer@x.com', undefined, 'CODE20');

    const call = provider.authorize.mock.calls[0][0];
    expect(call.amount).toBe('5000.00'); // sin descuento
    expect(call.applicationFee).toBe('750.00');
  });

  it('promo reservada pero la autorización RECHAZA → libera la reserva (releaseProPromo)', async () => {
    const { service, db, provider, promotions } = build();
    db.appointment.findUnique.mockResolvedValue(appt);
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx-1', status: 'PENDING' });
    promotions.resolveProPromo.mockResolvedValue({ promotionId: 'promo-1', discount: new Decimal('1000.00'), title: 'X' });
    promotions.reserveProPromo.mockResolvedValue(new Decimal('1000.00'));
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '1', status: 'rejected', statusDetail: 'cc' });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'REJECTED' });

    await expect(
      service.authorizeAppointmentService('appt-1', 'card', 'buyer@x.com', undefined, 'CODE20'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(promotions.releaseProPromo).toHaveBeenCalledWith('appt-1');
  });

  it('stacking: promo del pro (base) + fidelidad del cliente (fee), cada uno absorbe lo suyo', async () => {
    const { service, db, provider, promotions } = build();
    db.appointment.findUnique.mockResolvedValue(appt);
    db.transaction.findUnique.mockResolvedValue(null);
    db.paymentSellerAccount.findUnique.mockResolvedValue(LINKED);
    db.transaction.create.mockResolvedValue({ id: 'tx-1', status: 'PENDING' });
    provider.authorize.mockResolvedValue({ gatewayPaymentId: '9', status: 'authorized' });
    db.transaction.update.mockResolvedValue({ id: 'tx-1', status: 'AUTHORIZED' });
    promotions.resolveProPromo.mockResolvedValue({ promotionId: 'promo-1', discount: new Decimal('1000.00'), title: 'X' });
    promotions.reserveProPromo.mockResolvedValue(new Decimal('1000.00'));
    // fidelidad ARS 1000 pero acotada a 50% de la comisión (600) → 300
    db.rewardRedemption.findUnique.mockResolvedValue({
      clientId: 'c1', usedAt: null, expiresAt: null,
      reward: { rewardType: 'DISCOUNT_FIXED', discountPct: null, value: '1000.00' },
    });

    await service.authorizeAppointmentService('appt-1', 'card', 'buyer@x.com', 'redemption-1', 'CODE20');

    const call = provider.authorize.mock.calls[0][0];
    // grossAfterPro = 4000, commission = 600, clientDiscount = min(1000, 4000, 0.5×600=300) = 300
    expect(call.amount).toBe('3700.00'); // 4000 - 300: el cliente paga ambas
    expect(call.applicationFee).toBe('300.00'); // 600 - 300: solo la fidelidad baja el fee
  });
});
