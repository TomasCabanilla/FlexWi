import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProRewardsService } from './pro-rewards.service';

const CFG = {
  proRewards: {
    enabled: true,
    redemptionEnabled: false,
    maxGivebackRatio: 0.2,
    grantRates: { BRONZE: 0, SILVER: 0.1, GOLD: 0.15, PLATINUM: 0.2 },
    tierApptThresholds: { SILVER: 15, GOLD: 30, PLATINUM: 50 },
    tierRatingThresholds: { SILVER: 4.6, GOLD: 4.8, PLATINUM: 4.8 },
    eligibilityMinRating: 4.5,
    eligibilityMinReviews: 20,
    creditExpiryDays: 90,
    tierWindowDays: 90,
    breakagePct: 0.25,
  },
};

function build() {
  const db: any = {
    appointment: { findUnique: jest.fn(), count: jest.fn().mockResolvedValue(0) },
    professionalProfile: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn().mockResolvedValue({ rentalCreditBalance: '0.00' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    rentalCreditLedger: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  db.$transaction = jest.fn((cb: any) => cb(db));
  db.$queryRaw = jest.fn().mockResolvedValue([{ remainingAmount: '100.00', clawedBackAt: null }]);
  const config = { get: (k: string) => (CFG as any)[k] } as unknown as ConfigService;
  const audit = { log: jest.fn() } as unknown as AuditService;
  const service = new ProRewardsService(db as PrismaService, config, audit);
  return { service, db, audit };
}

function serviceTx(over: Record<string, any> = {}) {
  return {
    id: 'tx-1',
    type: 'SERVICE_PAYMENT',
    status: 'CAPTURED',
    appointmentId: 'appt-1',
    platformFeeAmount: new Prisma.Decimal('1000.00'),
    ...over,
  } as any;
}

describe('ProRewardsService.accrueFromServiceCapture', () => {
  it('acuña tierRate × comisión para un pro elegible (SILVER 10% de 1000 = 100)', async () => {
    const { service, db } = build();
    db.appointment.findUnique.mockResolvedValue({ professionalId: 'pro-1' });
    db.professionalProfile.findUnique.mockResolvedValue({
      id: 'pro-1',
      rewardTier: 'SILVER',
      isVerified: true,
      averageRating: '4.7',
      totalReviews: 40,
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '100.00' });

    await service.accrueFromServiceCapture(serviceTx());

    const upd = db.professionalProfile.update.mock.calls[0][0];
    expect(upd.data.lifetimeCommissionGenerated).toEqual({ increment: '1000.00' });
    expect(upd.data.rentalCreditBalance).toEqual({ increment: '100.00' });
    const ledger = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(ledger.data.creditDelta).toBe('100.00');
    expect(ledger.data.reason).toBe('ACCRUAL_COMMISSION');
    expect(ledger.data.sourceTransactionId).toBe('tx-1'); // idempotencia dura
    expect(ledger.data.expiresAt).toBeInstanceOf(Date);
  });

  it('NUNCA acuña más que maxGivebackRatio × comisión (PLATINUM 20% = piso 12% neto)', async () => {
    const { service, db } = build();
    db.appointment.findUnique.mockResolvedValue({ professionalId: 'pro-1' });
    db.professionalProfile.findUnique.mockResolvedValue({
      id: 'pro-1',
      rewardTier: 'PLATINUM',
      isVerified: true,
      averageRating: '4.9',
      totalReviews: 80,
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '200.00' });

    await service.accrueFromServiceCapture(serviceTx());

    const ledger = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(ledger.data.creditDelta).toBe('200.00'); // 20% de 1000; = maxGivebackRatio, nunca más
  });

  it('pro NO elegible (rating bajo): 0 créditos, pero registra lifetimeCommission + fila 0', async () => {
    const { service, db } = build();
    db.appointment.findUnique.mockResolvedValue({ professionalId: 'pro-1' });
    db.professionalProfile.findUnique.mockResolvedValue({
      id: 'pro-1',
      rewardTier: 'SILVER',
      isVerified: true,
      averageRating: '4.2', // < 4.5
      totalReviews: 40,
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '0.00' });

    await service.accrueFromServiceCapture(serviceTx());

    const upd = db.professionalProfile.update.mock.calls[0][0];
    expect(upd.data.lifetimeCommissionGenerated).toEqual({ increment: '1000.00' });
    expect(upd.data.rentalCreditBalance).toBeUndefined(); // no toca el balance
    const ledger = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(ledger.data.creditDelta).toBe('0.00');
    expect(ledger.data.expiresAt).toBeNull();
  });

  it('BRONZE (tasa 0): elegible pero acuña 0', async () => {
    const { service, db } = build();
    db.appointment.findUnique.mockResolvedValue({ professionalId: 'pro-1' });
    db.professionalProfile.findUnique.mockResolvedValue({
      id: 'pro-1',
      rewardTier: 'BRONZE',
      isVerified: true,
      averageRating: '4.7',
      totalReviews: 40,
    });
    await service.accrueFromServiceCapture(serviceTx());
    expect(db.rentalCreditLedger.create.mock.calls[0][0].data.creditDelta).toBe('0.00');
  });

  it('ignora transacciones que no sean SERVICE_PAYMENT capturado', async () => {
    const { service, db } = build();
    await service.accrueFromServiceCapture(serviceTx({ type: 'SPACE_RENTAL' }));
    await service.accrueFromServiceCapture(serviceTx({ status: 'AUTHORIZED' }));
    await service.accrueFromServiceCapture(serviceTx({ appointmentId: null }));
    expect(db.appointment.findUnique).not.toHaveBeenCalled();
  });

  it('idempotente: si la fila ya existe (P2002) no explota', async () => {
    const { service, db } = build();
    db.appointment.findUnique.mockResolvedValue({ professionalId: 'pro-1' });
    db.professionalProfile.findUnique.mockResolvedValue({
      id: 'pro-1',
      rewardTier: 'SILVER',
      isVerified: true,
      averageRating: '4.7',
      totalReviews: 40,
    });
    db.rentalCreditLedger.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '5' }),
    );
    await expect(service.accrueFromServiceCapture(serviceTx())).resolves.toBeUndefined();
  });

  it('no acuña si el feature está apagado', async () => {
    const { service, db } = build();
    (CFG.proRewards as any).enabled = false;
    await service.accrueFromServiceCapture(serviceTx());
    (CFG.proRewards as any).enabled = true;
    expect(db.appointment.findUnique).not.toHaveBeenCalled();
  });
});

describe('ProRewardsService.clawbackFromServiceRefund', () => {
  it('revierte crédito + comisión de vida ante refund total (idempotente por CAS)', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findFirst.mockResolvedValue({
      id: 'led-1',
      professionalId: 'pro-1',
      creditDelta: new Prisma.Decimal('100.00'),
      commissionBasis: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({
      rentalCreditBalance: new Prisma.Decimal('100.00'),
      lifetimeCommissionGenerated: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '0.00' });

    await service.clawbackFromServiceRefund(serviceTx({ grossAmount: new Prisma.Decimal('1000.00') }));

    const upd = db.professionalProfile.update.mock.calls[0][0];
    expect(upd.data.rentalCreditBalance).toEqual({ decrement: '100.00' });
    expect(upd.data.lifetimeCommissionGenerated).toEqual({ decrement: '1000.00' });
    const row = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(row.data.reason).toBe('CLAWBACK');
    expect(row.data.creditDelta).toBe('-100.00');
  });

  it('refund parcial prorratea el clawback (50% → -50 crédito)', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findFirst.mockResolvedValue({
      id: 'led-1',
      professionalId: 'pro-1',
      creditDelta: new Prisma.Decimal('100.00'),
      commissionBasis: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({
      rentalCreditBalance: new Prisma.Decimal('100.00'),
      lifetimeCommissionGenerated: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '50.00' });

    await service.clawbackFromServiceRefund(
      serviceTx({ grossAmount: new Prisma.Decimal('1000.00') }),
      '500.00', // refund parcial de la mitad
      '1000.00',
    );
    expect(db.professionalProfile.update.mock.calls[0][0].data.rentalCreditBalance).toEqual({
      decrement: '50.00',
    });
  });

  it('nunca deja el balance negativo: clampa el decremento al saldo disponible', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findFirst.mockResolvedValue({
      id: 'led-1',
      professionalId: 'pro-1',
      creditDelta: new Prisma.Decimal('100.00'),
      commissionBasis: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({
      rentalCreditBalance: new Prisma.Decimal('30.00'), // ya gastó/venció parte
      lifetimeCommissionGenerated: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '0.00' });

    await service.clawbackFromServiceRefund(serviceTx({ grossAmount: new Prisma.Decimal('1000.00') }));
    expect(db.professionalProfile.update.mock.calls[0][0].data.rentalCreditBalance).toEqual({
      decrement: '30.00', // no 100
    });
  });

  it('concurrencia: usa el remanente FRESCO leído con FOR UPDATE (no el stale) → clawback acotado', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findFirst.mockResolvedValue({
      id: 'led-1',
      professionalId: 'pro-1',
      creditDelta: new Prisma.Decimal('100.00'),
      commissionBasis: new Prisma.Decimal('1000.00'),
    });
    // Una redención concurrente ya bajó el remanente del lote a 40 (lo lee el FOR UPDATE).
    db.$queryRaw.mockResolvedValue([{ remainingAmount: '40.00', clawedBackAt: null }]);
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({
      rentalCreditBalance: new Prisma.Decimal('140.00'),
      lifetimeCommissionGenerated: new Prisma.Decimal('1000.00'),
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '100.00' });

    await service.clawbackFromServiceRefund(serviceTx({ grossAmount: new Prisma.Decimal('1000.00') }));

    // Clawbackea SOLO los 40 vivos, no los 100 stale.
    expect(db.professionalProfile.update.mock.calls[0][0].data.rentalCreditBalance).toEqual({
      decrement: '40.00',
    });
    // El lote queda en 0 (40 - 40) y marcado clawedBackAt.
    const lotUpd = db.rentalCreditLedger.update.mock.calls[0][0];
    expect(lotUpd.data.remainingAmount).toBe('0.00');
    expect(lotUpd.data.clawedBackAt).toBeInstanceOf(Date);
  });

  it('idempotente: si el lote ya está clawedBack (FOR UPDATE lo ve) → no-op', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findFirst.mockResolvedValue({
      id: 'led-1',
      professionalId: 'pro-1',
      creditDelta: new Prisma.Decimal('100.00'),
      commissionBasis: new Prisma.Decimal('1000.00'),
    });
    db.$queryRaw.mockResolvedValue([{ remainingAmount: '0.00', clawedBackAt: new Date() }]);
    await service.clawbackFromServiceRefund(serviceTx({ grossAmount: new Prisma.Decimal('1000.00') }));
    expect(db.professionalProfile.update).not.toHaveBeenCalled();
  });

  it('no hay acuñación viva que revertir → no-op', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findFirst.mockResolvedValue(null);
    await service.clawbackFromServiceRefund(serviceTx());
    expect(db.professionalProfile.update).not.toHaveBeenCalled();
  });

  it('ignora transacciones que no sean SERVICE_PAYMENT', async () => {
    const { service, db } = build();
    await service.clawbackFromServiceRefund(serviceTx({ type: 'SPACE_RENTAL' }));
    expect(db.rentalCreditLedger.findFirst).not.toHaveBeenCalled();
  });
});

describe('ProRewardsService.reserveRentalCredits (FIFO)', () => {
  it('consume FIFO cruzando lotes; UNA fila REDEEM_RENTAL; balance -= exactamente lo consumido', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findMany.mockResolvedValue([
      { id: 'l1', remainingAmount: new Prisma.Decimal('100.00') },
      { id: 'l2', remainingAmount: new Prisma.Decimal('80.00') },
    ]);
    db.professionalProfile.updateMany.mockResolvedValue({ count: 1 });
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({ rentalCreditBalance: '30.00' });

    const consumed = await service.reserveRentalCredits(
      'pro-1',
      new Decimal('150.00'),
      'sub-1',
      'book-1',
      db,
    );

    expect(consumed.toFixed(2)).toBe('150.00');
    // Dos decrementos por-lote: 100 de l1 y 50 de l2.
    expect(db.rentalCreditLedger.updateMany).toHaveBeenCalledTimes(2);
    expect(db.rentalCreditLedger.updateMany.mock.calls[0][0].data).toEqual({
      remainingAmount: { decrement: '100.00' },
    });
    expect(db.rentalCreditLedger.updateMany.mock.calls[1][0].data).toEqual({
      remainingAmount: { decrement: '50.00' },
    });
    // Balance -= exactamente 150 (CAS con guardia >= consumido).
    expect(db.professionalProfile.updateMany.mock.calls[0][0].data).toEqual({
      rentalCreditBalance: { decrement: '150.00' },
    });
    // UNA sola fila REDEEM_RENTAL con sourceTransactionId (idempotencia dura).
    const redeem = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(redeem.data.reason).toBe('REDEEM_RENTAL');
    expect(redeem.data.creditDelta).toBe('-150.00');
    expect(redeem.data.sourceTransactionId).toBe('sub-1');
  });

  it('CAS de lote perdida (redención concurrente) → consume menos, nunca de más', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findMany.mockResolvedValue([
      { id: 'l1', remainingAmount: new Prisma.Decimal('100.00') },
      { id: 'l2', remainingAmount: new Prisma.Decimal('80.00') },
    ]);
    // El primer lote lo tomó otro proceso (count 0); el segundo entra (count 1).
    db.rentalCreditLedger.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });
    db.professionalProfile.updateMany.mockResolvedValue({ count: 1 });
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({ rentalCreditBalance: '20.00' });

    const consumed = await service.reserveRentalCredits(
      'pro-1',
      new Decimal('150.00'),
      'sub-1',
      'book-1',
      db,
    );
    expect(consumed.toFixed(2)).toBe('80.00'); // solo l2
    expect(db.professionalProfile.updateMany.mock.calls[0][0].data).toEqual({
      rentalCreditBalance: { decrement: '80.00' },
    });
  });

  it('sin lotes vivos → consume 0, no toca el balance', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findMany.mockResolvedValue([]);
    const consumed = await service.reserveRentalCredits('pro-1', new Decimal('100'), 's', 'b', db);
    expect(consumed.toFixed(2)).toBe('0.00');
    expect(db.professionalProfile.updateMany).not.toHaveBeenCalled();
  });

  it('aborta (throw) si el balance quedó por debajo de lo consumido (invariante roto)', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findMany.mockResolvedValue([
      { id: 'l1', remainingAmount: new Prisma.Decimal('100.00') },
    ]);
    db.professionalProfile.updateMany.mockResolvedValue({ count: 0 }); // balance < consumido
    await expect(
      service.reserveRentalCredits('pro-1', new Decimal('100'), 's', 'b', db),
    ).rejects.toThrow(/balance/);
  });
});

describe('ProRewardsService.restoreRentalCredits', () => {
  it('re-incrementa el balance y crea un lote REDEEM_REVERSAL vivo', async () => {
    const { service, db } = build();
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '150.00' });
    await service.restoreRentalCredits('pro-1', new Decimal('150.00'), 'sub-1', 'book-1', db);
    expect(db.professionalProfile.update.mock.calls[0][0].data).toEqual({
      rentalCreditBalance: { increment: '150.00' },
    });
    const row = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(row.data.reason).toBe('REDEEM_REVERSAL');
    expect(row.data.creditDelta).toBe('150.00');
    expect(row.data.remainingAmount).toBe('150.00'); // vivo de nuevo
    expect(row.data.expiresAt).toBeInstanceOf(Date);
  });
});

describe('ProRewardsService.recomputeTier', () => {
  it('30 turnos + rating 4.8 → GOLD', async () => {
    const { service, db } = build();
    db.appointment.count.mockResolvedValue(30);
    db.professionalProfile.findUnique.mockResolvedValue({ averageRating: '4.8', rewardTier: 'SILVER' });
    const tier = await service.recomputeTier('pro-1');
    expect(tier).toBe('GOLD');
    expect(db.professionalProfile.update.mock.calls[0][0].data.rewardTier).toBe('GOLD');
  });

  it('50 turnos pero rating 4.7 → SILVER (dual-gate: GOLD/PLATINUM exigen 4.8)', async () => {
    const { service, db } = build();
    db.appointment.count.mockResolvedValue(50);
    db.professionalProfile.findUnique.mockResolvedValue({ averageRating: '4.7', rewardTier: 'GOLD' });
    expect(await service.recomputeTier('pro-1')).toBe('SILVER');
  });

  it('50 turnos + rating 4.9 → PLATINUM', async () => {
    const { service, db } = build();
    db.appointment.count.mockResolvedValue(50);
    db.professionalProfile.findUnique.mockResolvedValue({ averageRating: '4.9', rewardTier: 'GOLD' });
    expect(await service.recomputeTier('pro-1')).toBe('PLATINUM');
  });

  it('pocos turnos → BRONZE', async () => {
    const { service, db } = build();
    db.appointment.count.mockResolvedValue(5);
    db.professionalProfile.findUnique.mockResolvedValue({ averageRating: '5.0', rewardTier: 'SILVER' });
    expect(await service.recomputeTier('pro-1')).toBe('BRONZE');
  });
});

describe('ProRewardsService.expireStaleCredits', () => {
  it('vence una acuñación pasada de expiresAt: escribe EXPIRE y baja el balance', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findMany.mockResolvedValue([
      { id: 'led-1', professionalId: 'pro-1', remainingAmount: new Prisma.Decimal('100.00') },
    ]);
    db.professionalProfile.findUniqueOrThrow.mockResolvedValue({
      rentalCreditBalance: new Prisma.Decimal('100.00'),
    });
    db.professionalProfile.update.mockResolvedValue({ rentalCreditBalance: '0.00' });

    const res = await service.expireStaleCredits();

    expect(res.processed).toBe(1);
    expect(res.expired).toBe('100.00');
    expect(db.rentalCreditLedger.updateMany).toHaveBeenCalled(); // marca expiredAt (CAS)
    const expireRow = db.rentalCreditLedger.create.mock.calls[0][0];
    expect(expireRow.data.reason).toBe('EXPIRE');
    expect(expireRow.data.creditDelta).toBe('-100.00');
  });

  it('CAS perdido (otro proceso ya marcó): no escribe EXPIRE', async () => {
    const { service, db } = build();
    db.rentalCreditLedger.findMany.mockResolvedValue([
      { id: 'led-1', professionalId: 'pro-1', remainingAmount: new Prisma.Decimal('100.00') },
    ]);
    db.rentalCreditLedger.updateMany.mockResolvedValue({ count: 0 });
    await service.expireStaleCredits();
    expect(db.rentalCreditLedger.create).not.toHaveBeenCalled();
  });
});
