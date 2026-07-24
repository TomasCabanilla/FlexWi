import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient, UserRole } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';
import { configureValidationAndFilters } from '../../src/common/bootstrap/configure-app';
import { EncryptionService } from '../../src/crypto/encryption.service';
import { PaymentsService } from '../../src/payments/payments.service';
import { PAYMENT_PROVIDER } from '../../src/payments/ports/payment-provider.port';
import { ProRewardsService } from '../../src/pro-rewards/pro-rewards.service';
import { AppModule } from '../../src/app.module';

/**
 * Redención de créditos de alquiler (Fase 2, e2e sobre DB REAL). Mecánica (Y): el dueño cobra el
 * 100% (captureRental, aparte), la plataforma le paga al PRO un rebate por payout consumiendo sus
 * créditos FIFO. Se prueba: FIFO real en SQL, subsidize→confirm, fail-closed (payout rejected →
 * rollback + restitución), y la regresión expiry-vs-redención. El provider MP se reemplaza por un
 * fake controlable (no hay money-out en vivo aún; ese path se valida en sandbox antes de encender).
 */
describe('Pro-rewards redención (Fase 2, e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let payments: PaymentsService;
  let rewards: ProRewardsService;
  let encryption: EncryptionService;
  let platformUserId: string;

  // Fake provider: sólo payout es relevante; se controla su respuesta por test.
  let payoutResponse: { gatewayPayoutId: string; status: string } = {
    gatewayPayoutId: 'po-1',
    status: 'completed',
  };
  const fakeProvider: any = {
    payout: jest.fn(async () => payoutResponse),
    authorize: jest.fn(),
    capture: jest.fn(),
    refund: jest.fn(),
    getPayment: jest.fn(),
    cancelAuthorization: jest.fn(),
    tokenizeCard: jest.fn(),
    createSellerLink: jest.fn(),
    exchangeOAuthCode: jest.fn(),
    refreshOAuthToken: jest.fn(),
    verifyWebhook: jest.fn(),
  };

  const linkedAccount = (userId: string, collectorId: string) =>
    prisma.paymentSellerAccount.create({
      data: {
        userId,
        provider: 'MERCADO_PAGO',
        status: 'LINKED',
        collectorId,
        accessToken: encryption.encrypt(`token-${collectorId}`),
      },
    });

  const seedPro = async (balance = '0.00') => {
    const u = await prisma.user.create({
      data: { email: `redpro-${randomUUID()}@flexwi.test`, firstName: 'Red', lastName: 'Pro' },
    });
    await prisma.userRoleAssignment.create({
      data: { userId: u.id, role: UserRole.PROFESSIONAL, status: 'APPROVED', approvedAt: new Date() },
    });
    const profile = await prisma.professionalProfile.create({
      data: { userId: u.id, publicSlug: `redpro-${randomUUID()}`, rentalCreditBalance: balance },
    });
    await linkedAccount(u.id, `pro-col-${randomUUID()}`);
    return { userId: u.id, proId: profile.id };
  };

  /** Agrega un lote vivo (ACCRUAL) con vencimiento y sube el balance materializado. */
  const addLot = async (proId: string, amount: string, expiresAt: Date) => {
    const row = await prisma.rentalCreditLedger.create({
      data: {
        professionalId: proId,
        creditDelta: amount,
        reason: 'ACCRUAL_COMMISSION',
        balanceAfter: '0.00',
        remainingAmount: amount,
        expiresAt,
        sourceTransactionId: `acc-${randomUUID()}`,
      },
    });
    await prisma.professionalProfile.update({
      where: { id: proId },
      data: { rentalCreditBalance: { increment: amount } },
    });
    return row.id;
  };

  /** Siembra un alquiler CAPTURADO (cadena owner→venue→space→booking→tx). */
  const seedCapturedRental = async (proUserId: string, proId: string, gross: string) => {
    const ownerUser = await prisma.user.create({
      data: { email: `redown-${randomUUID()}@flexwi.test`, firstName: 'Own', lastName: 'Er' },
    });
    const owner = await prisma.ownerProfile.create({
      data: { userId: ownerUser.id, businessName: 'Biz' },
    });
    await linkedAccount(ownerUser.id, `own-col-${randomUUID()}`);
    const venue = await prisma.venue.create({
      data: { ownerId: owner.id, name: 'V', address: 'A', city: 'CABA', lat: '-34.6', lng: '-58.38', status: 'ACTIVE' },
    });
    const space = await prisma.space.create({
      data: { venueId: venue.id, name: `S-${randomUUID()}`, spaceType: 'CHAIR', basePriceHour: '1000.00' },
    });
    const start = new Date(Date.now() - 3_600_000);
    const booking = await prisma.spaceBooking.create({
      data: {
        spaceId: space.id,
        professionalId: proId,
        startDatetime: start,
        endDatetime: new Date(start.getTime() + 3_600_000),
        bookedHours: '1.00',
        pricePerHour: '1000.00',
        totalAmount: gross,
        status: 'CONFIRMED',
      },
    });
    await prisma.transaction.create({
      data: {
        type: 'SPACE_RENTAL',
        provider: 'MERCADO_PAGO',
        spaceBookingId: booking.id,
        payerUserId: proUserId,
        grossAmount: gross,
        status: 'CAPTURED',
        capturedAt: new Date(),
        idempotencyKey: `rent-${randomUUID()}`,
      },
    });
    return booking.id;
  };

  beforeAll(async () => {
    prisma = new PrismaClient();
    const platform = await prisma.user.create({
      data: { email: `platform-${randomUUID()}@flexwi.test`, firstName: 'Plat', lastName: 'Form' },
    });
    platformUserId = platform.id;
    process.env.PLATFORM_USER_ID = platformUserId;
    process.env.REWARD_REDEMPTION_ENABLED = 'true';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYMENT_PROVIDER)
      .useValue(fakeProvider)
      .compile();
    app = moduleRef.createNestApplication();
    configureValidationAndFilters(app);
    await app.init();
    payments = app.get(PaymentsService);
    rewards = app.get(ProRewardsService);
    encryption = app.get(EncryptionService);

    await linkedAccount(platformUserId, 'platform-collector');
  });

  afterAll(async () => {
    delete process.env.PLATFORM_USER_ID;
    delete process.env.REWARD_REDEMPTION_ENABLED;
    await prisma.$disconnect();
    await app.close();
  });

  // ---------------------------------------------------------- FIFO real en DB

  it('reserveRentalCredits consume FIFO (vence primero) cruzando lotes; balance y remanentes exactos', async () => {
    const { proId } = await seedPro();
    const soon = new Date(Date.now() + 10 * 86_400_000);
    const later = new Date(Date.now() + 80 * 86_400_000);
    const lotOld = await addLot(proId, '100.00', soon); // vence antes → se consume primero
    const lotNew = await addLot(proId, '80.00', later);

    const subsidyTxId = `sub-${randomUUID()}`;
    const consumed = await prisma.$transaction((tx) =>
      rewards.reserveRentalCredits(proId, new Decimal('150.00'), subsidyTxId, 'book-x', tx),
    );
    expect(consumed.toFixed(2)).toBe('150.00');

    const old = await prisma.rentalCreditLedger.findUnique({ where: { id: lotOld } });
    const fresh = await prisma.rentalCreditLedger.findUnique({ where: { id: lotNew } });
    expect(Number(old!.remainingAmount)).toBe(0); // consumido entero (FIFO)
    expect(Number(fresh!.remainingAmount)).toBe(30); // 80 - 50
    const pro = await prisma.professionalProfile.findUnique({ where: { id: proId } });
    expect(Number(pro!.rentalCreditBalance)).toBe(30); // 180 - 150
    const redeem = await prisma.rentalCreditLedger.findUnique({ where: { sourceTransactionId: subsidyTxId } });
    expect(redeem!.reason).toBe('REDEEM_RENTAL');
    expect(Number(redeem!.creditDelta)).toBe(-150);
  });

  it('regresión expiry-vs-redención: un lote parcialmente redimido vence SOLO su remanente; el fresco intacto', async () => {
    const { proId } = await seedPro();
    const soon = new Date(Date.now() + 1 * 86_400_000); // vence pronto pero AÚN vivo
    const future = new Date(Date.now() + 80 * 86_400_000);
    const oldLot = await addLot(proId, '100.00', soon);
    const freshLot = await addLot(proId, '60.00', future);
    // Redimir 40: FIFO consume el que vence antes (el viejo) → queda remanente 60 en el viejo.
    await prisma.$transaction((tx) =>
      rewards.reserveRentalCredits(proId, new Decimal('40.00'), `sub-${randomUUID()}`, 'b', tx),
    );
    // Ahora el lote viejo vence (simula el paso del tiempo).
    await prisma.rentalCreditLedger.update({
      where: { id: oldLot },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await rewards.expireStaleCredits();
    expect(Number(res.expired)).toBe(60); // solo el REMANENTE (60), NO los 100 originales (bug arreglado)

    const old = await prisma.rentalCreditLedger.findUnique({ where: { id: oldLot } });
    const fresh = await prisma.rentalCreditLedger.findUnique({ where: { id: freshLot } });
    expect(Number(old!.remainingAmount)).toBe(0);
    expect(old!.expiredAt).toBeTruthy();
    expect(Number(fresh!.remainingAmount)).toBe(60); // fresco intacto
    const pro = await prisma.professionalProfile.findUnique({ where: { id: proId } });
    expect(Number(pro!.rentalCreditBalance)).toBe(60); // 160 - 40 redimido - 60 vencido
  });

  // ------------------------------------------------- subsidize end-to-end

  it('subsidize → payout completed: el pro recibe rebate, subsidio CAPTURED, par de asientos (dueño intacto)', async () => {
    const { userId, proId } = await seedPro();
    await addLot(proId, '500.00', new Date(Date.now() + 80 * 86_400_000));
    const bookingId = await seedCapturedRental(userId, proId, '2000.00');
    payoutResponse = { gatewayPayoutId: 'po-ok', status: 'completed' };

    await payments.subsidizeRentalIfEligible(bookingId);

    const subsidy = await prisma.transaction.findUnique({
      where: { idempotencyKey: `subsidy-${bookingId}` },
    });
    expect(subsidy!.status).toBe('CAPTURED');
    expect(subsidy!.type).toBe('RENTAL_SUBSIDY');
    expect(subsidy!.beneficiaryUserId).toBe(userId);
    // Reservó min(500, 50%×2000=1000) = 500.
    expect(Number(subsidy!.grossAmount)).toBe(500);
    const pro = await prisma.professionalProfile.findUnique({ where: { id: proId } });
    expect(Number(pro!.rentalCreditBalance)).toBe(0); // 500 - 500 consumidos
    const entries = await prisma.ledgerEntry.findMany({ where: { transactionId: subsidy!.id } });
    const types = entries.map((e) => e.entryType).sort();
    expect(types).toEqual(['RENTAL_SUBSIDY_CREDIT', 'RENTAL_SUBSIDY_EXPENSE']);

    // Idempotente: un segundo intento no re-paga ni re-consume.
    fakeProvider.payout.mockClear();
    await payments.subsidizeRentalIfEligible(bookingId);
    expect(fakeProvider.payout).not.toHaveBeenCalled();
  });

  it('fail-closed: payout rejected → subsidio CANCELLED + créditos restituidos (lote REDEEM_REVERSAL)', async () => {
    const { userId, proId } = await seedPro();
    await addLot(proId, '300.00', new Date(Date.now() + 80 * 86_400_000));
    const bookingId = await seedCapturedRental(userId, proId, '2000.00');
    payoutResponse = { gatewayPayoutId: 'po-rej', status: 'rejected' };

    await payments.subsidizeRentalIfEligible(bookingId);

    const subsidy = await prisma.transaction.findUnique({
      where: { idempotencyKey: `subsidy-${bookingId}` },
    });
    expect(subsidy!.status).toBe('CANCELLED');
    const pro = await prisma.professionalProfile.findUnique({ where: { id: proId } });
    expect(Number(pro!.rentalCreditBalance)).toBe(300); // restituido a lo original
    const reversal = await prisma.rentalCreditLedger.findFirst({
      where: { professionalId: proId, reason: 'REDEEM_REVERSAL' },
    });
    expect(reversal).toBeTruthy();
    expect(Number(reversal!.remainingAmount)).toBe(300); // re-gastable
    // Sin asientos de confirmación.
    const entries = await prisma.ledgerEntry.findMany({ where: { transactionId: subsidy!.id } });
    expect(entries).toHaveLength(0);
  });

  it('clawback parcial de servicio deja el remanente VIVO y redimible (no lo estranda)', async () => {
    const { proId } = await seedPro();
    const srcTxId = `svc-${randomUUID()}`;
    await prisma.rentalCreditLedger.create({
      data: {
        professionalId: proId,
        creditDelta: '100.00',
        reason: 'ACCRUAL_COMMISSION',
        balanceAfter: '100.00',
        remainingAmount: '100.00',
        commissionBasis: '1000.00',
        sourceTransactionId: srcTxId,
        expiresAt: new Date(Date.now() + 80 * 86_400_000),
      },
    });
    await prisma.professionalProfile.update({
      where: { id: proId },
      data: { rentalCreditBalance: '100.00', lifetimeCommissionGenerated: '1000.00' },
    });

    // Refund parcial (50%) del servicio → clawback 50; el lote queda clawed pero con remanente 50.
    await rewards.clawbackFromServiceRefund(
      { id: srcTxId, type: 'SERVICE_PAYMENT', grossAmount: new Prisma.Decimal('1000.00') } as never,
      '500.00',
      '1000.00',
    );
    const lot = await prisma.rentalCreditLedger.findUnique({ where: { sourceTransactionId: srcTxId } });
    expect(Number(lot!.remainingAmount)).toBe(50); // remanente VIVO (no estrangulado)
    expect(lot!.clawedBackAt).toBeTruthy();
    const pro = await prisma.professionalProfile.findUnique({ where: { id: proId } });
    expect(Number(pro!.rentalCreditBalance)).toBe(50);

    // El remanente sigue REDIMIBLE (reserve ya no excluye por clawedBackAt).
    const consumed = await prisma.$transaction((tx) =>
      rewards.reserveRentalCredits(proId, new Decimal('50.00'), `sub-${randomUUID()}`, 'b', tx),
    );
    expect(consumed.toFixed(2)).toBe('50.00');
    const after = await prisma.professionalProfile.findUnique({ where: { id: proId } });
    expect(Number(after!.rentalCreditBalance)).toBe(0);
  });

  it('sin créditos → no crea subsidio', async () => {
    const { userId, proId } = await seedPro();
    const bookingId = await seedCapturedRental(userId, proId, '2000.00');
    await payments.subsidizeRentalIfEligible(bookingId);
    const subsidy = await prisma.transaction.findUnique({
      where: { idempotencyKey: `subsidy-${bookingId}` },
    });
    expect(subsidy).toBeNull();
  });
});
