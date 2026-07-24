import { INestApplication } from '@nestjs/common';
import { Prisma, PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ProRewardsService } from '../../src/pro-rewards/pro-rewards.service';
import { createTestApp } from '../utils/create-test-app';

/**
 * Premios del profesional (estilo Uber) — Fase 1: niveles + acuñación de créditos de alquiler +
 * display. La acuñación la dispara payments al capturar el servicio; en e2e se invoca el service.
 * Garantías clave: rentable por construcción (crédito = tierRate × comisión), idempotente por
 * sourceTransactionId, gate de elegibilidad, y vencimiento del pasivo.
 */
describe('Pro-rewards (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  let rewards: ProRewardsService;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = (email: string) =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Pro', lastName: 'Reward' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeClient = async () => {
    const email = `pr-cli-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    const client = await prisma.clientProfile.findUnique({ where: { userId: u!.id } });
    return { clientId: client!.id, token: await login(email) };
  };

  const makePro = async (over: Record<string, unknown> = {}) => {
    const tag = randomUUID();
    const email = `pr-pro-${tag}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: u!.id, role: UserRole.PROFESSIONAL, status: 'APPROVED', approvedAt: new Date() },
    });
    const profile = await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: `pr-pro-${tag}`, ...over },
    });
    return { userId: u!.id, proId: profile.id, token: await login(email) };
  };

  /** Pro elegible: verificado + rating ≥ 4.5 + ≥ 20 reviews, en el nivel dado. */
  const makeEligiblePro = (tier: 'SILVER' | 'GOLD' | 'PLATINUM' = 'SILVER') =>
    makePro({ isVerified: true, averageRating: '4.7', totalReviews: 40, rewardTier: tier });

  const seedCompleted = async (clientId: string, proId: string, daysAgo: number) => {
    const start = new Date(Date.now() - daysAgo * 86_400_000);
    return prisma.appointment.create({
      data: {
        clientId,
        professionalId: proId,
        startDatetime: start,
        endDatetime: new Date(start.getTime() + 3_600_000),
        totalDurationMin: 60,
        totalAmount: '5000.00',
        status: 'COMPLETED',
        qrCode: randomUUID(),
        confirmationCode: randomUUID(),
      },
    });
  };

  /** Objeto Transaction sintético (accrue lo recibe por parámetro; no lo lee de la DB). */
  const capturedServiceTx = (appointmentId: string, fee: string, id = `tx-${randomUUID()}`) =>
    ({
      id,
      type: 'SERVICE_PAYMENT',
      status: 'CAPTURED',
      appointmentId,
      grossAmount: new Prisma.Decimal('5000.00'),
      platformFeeAmount: new Prisma.Decimal(fee),
    }) as never;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
    rewards = app.get(ProRewardsService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  // -------------------------------------------------------------- summary

  it('GET /pro-rewards/me para un pro nuevo → BRONZE, 0 créditos, faltan 15 al SILVER', async () => {
    const pro = await makePro();
    const me = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(me.body.tier).toBe('BRONZE');
    expect(Number(me.body.rentalCreditBalance)).toBe(0);
    expect(me.body.grantRate).toBe(0);
    expect(me.body.nextTier).toBe('SILVER');
    expect(me.body.apptsToNextTier).toBe(15);
    expect(me.body.eligibleToAccrue).toBe(false); // sin reviews
  });

  it('un CLIENTE sin perfil profesional no puede ver /pro-rewards/me (403)', async () => {
    const client = await makeClient();
    await request(http).get('/pro-rewards/me').set(auth(client.token)).expect(403);
  });

  // ----------------------------------------------------------- acuñación

  it('acuña tierRate × comisión al capturar (SILVER 10% de 1000 = 100) e es idempotente', async () => {
    const client = await makeClient();
    const pro = await makeEligiblePro('SILVER');
    const appt = await seedCompleted(client.clientId, pro.proId, 1);
    const tx = capturedServiceTx(appt.id, '1000.00');

    await rewards.accrueFromServiceCapture(tx);
    await rewards.accrueFromServiceCapture(tx); // idempotente (mismo sourceTransactionId)

    const me = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(Number(me.body.rentalCreditBalance)).toBe(100);
    expect(me.body.eligibleToAccrue).toBe(true);

    const ledger = await request(http)
      .get('/pro-rewards/me/ledger')
      .set(auth(pro.token))
      .expect(200);
    const accruals = ledger.body.filter((l: { reason: string }) => l.reason === 'ACCRUAL_COMMISSION');
    expect(accruals).toHaveLength(1); // no se duplicó
    expect(Number(accruals[0].creditDelta)).toBe(100);
    expect(Number(accruals[0].commissionBasis)).toBe(1000);

    const profile = await prisma.professionalProfile.findUnique({ where: { id: pro.proId } });
    expect(Number(profile!.lifetimeCommissionGenerated)).toBe(1000);
  });

  it('pro NO elegible (sin reviews): registra comisión pero acuña 0 créditos', async () => {
    const client = await makeClient();
    const pro = await makePro({ isVerified: true, averageRating: '4.7', totalReviews: 0, rewardTier: 'SILVER' });
    const appt = await seedCompleted(client.clientId, pro.proId, 1);
    await rewards.accrueFromServiceCapture(capturedServiceTx(appt.id, '1000.00'));

    const me = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(Number(me.body.rentalCreditBalance)).toBe(0);
    const profile = await prisma.professionalProfile.findUnique({ where: { id: pro.proId } });
    expect(Number(profile!.lifetimeCommissionGenerated)).toBe(1000); // se registra igual
  });

  it('PLATINUM acuña 20% (= maxGivebackRatio): el piso neto se respeta', async () => {
    const client = await makeClient();
    const pro = await makeEligiblePro('PLATINUM');
    const appt = await seedCompleted(client.clientId, pro.proId, 1);
    await rewards.accrueFromServiceCapture(capturedServiceTx(appt.id, '1000.00'));
    const me = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(Number(me.body.rentalCreditBalance)).toBe(200);
  });

  it('clawback: un refund revierte el crédito acuñado y la comisión de vida (idempotente)', async () => {
    const client = await makeClient();
    const pro = await makeEligiblePro('SILVER');
    const appt = await seedCompleted(client.clientId, pro.proId, 1);
    const tx = capturedServiceTx(appt.id, '1000.00'); // mismo tx para acuñar y revertir

    await rewards.accrueFromServiceCapture(tx); // +100 crédito, +1000 lifetime

    const before = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(Number(before.body.rentalCreditBalance)).toBe(100);

    await rewards.clawbackFromServiceRefund(tx); // refund total
    await rewards.clawbackFromServiceRefund(tx); // idempotente

    const after = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(Number(after.body.rentalCreditBalance)).toBe(0); // crédito sin respaldo revertido

    const profile = await prisma.professionalProfile.findUnique({ where: { id: pro.proId } });
    expect(Number(profile!.lifetimeCommissionGenerated)).toBe(0); // comisión devuelta, métrica honesta

    const ledger = await request(http).get('/pro-rewards/me/ledger').set(auth(pro.token)).expect(200);
    const clawbacks = ledger.body.filter((l: { reason: string }) => l.reason === 'CLAWBACK');
    expect(clawbacks).toHaveLength(1); // no se duplicó
    expect(Number(clawbacks[0].creditDelta)).toBe(-100);
  });

  // -------------------------------------------------------------- niveles

  it('recomputeTier: 15 turnos completados (90d) + rating 4.7 → SILVER', async () => {
    const client = await makeClient();
    const pro = await makePro({ isVerified: true, averageRating: '4.7', totalReviews: 40 });
    for (let i = 0; i < 15; i += 1) {
      await seedCompleted(client.clientId, pro.proId, 10 + i);
    }
    const tier = await rewards.recomputeTier(pro.proId);
    expect(tier).toBe('SILVER');

    const me = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(me.body.tier).toBe('SILVER');
    expect(me.body.completedLast90d).toBe(15);
    expect(me.body.nextTier).toBe('GOLD');
    expect(me.body.grantRate).toBeGreaterThan(0);
  });

  it('turnos fuera de la ventana de 90d no cuentan para el nivel', async () => {
    const client = await makeClient();
    const pro = await makePro({ isVerified: true, averageRating: '4.9', totalReviews: 40 });
    for (let i = 0; i < 20; i += 1) {
      await seedCompleted(client.clientId, pro.proId, 120 + i); // > 90d atrás
    }
    expect(await rewards.recomputeTier(pro.proId)).toBe('BRONZE');
  });

  // ----------------------------------------------------------- vencimiento

  it('expireStaleCredits vence acuñaciones pasadas de expiresAt y baja el balance', async () => {
    const client = await makeClient();
    const pro = await makeEligiblePro('SILVER');
    const appt = await seedCompleted(client.clientId, pro.proId, 1);
    await rewards.accrueFromServiceCapture(capturedServiceTx(appt.id, '1000.00')); // +100

    // Forzar el vencimiento al pasado.
    await prisma.rentalCreditLedger.updateMany({
      where: { professionalId: pro.proId, reason: 'ACCRUAL_COMMISSION' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await rewards.expireStaleCredits();
    expect(Number(res.expired)).toBeGreaterThanOrEqual(100);

    const me = await request(http).get('/pro-rewards/me').set(auth(pro.token)).expect(200);
    expect(Number(me.body.rentalCreditBalance)).toBe(0);

    // Idempotente: una segunda corrida no vuelve a vencerlo.
    const again = await rewards.expireStaleCredits();
    const ledger = await request(http).get('/pro-rewards/me/ledger').set(auth(pro.token)).expect(200);
    const expires = ledger.body.filter((l: { reason: string }) => l.reason === 'EXPIRE');
    expect(expires).toHaveLength(1);
    expect(again).toBeDefined();
  });
});
