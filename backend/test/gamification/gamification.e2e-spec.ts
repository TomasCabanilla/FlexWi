import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { GamificationService } from '../../src/gamification/gamification.service';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 7 — Gamificación: puntos (acreditación idempotente al COMPLETED + anti-abuso), niveles,
 * catálogo de recompensas + canje, ruleta apagada por feature flag, y reporte de pasivo.
 * El "award" lo dispara metered al cerrar; en e2e se invoca el service directamente.
 */
describe('Gamificación (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  let gami: GamificationService;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = (email: string) =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Gami', lastName: 'User' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeClient = async () => {
    const email = `gami-cli-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    const client = await prisma.clientProfile.findUnique({ where: { userId: u!.id } });
    return { email, userId: u!.id, clientId: client!.id, token: await login(email) };
  };

  const makePro = async () => {
    const email = `gami-pro-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    const profile = await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: `gami-pro-${randomUUID()}` },
    });
    return { email, userId: u!.id, proId: profile.id };
  };

  const makeAdmin = async () => {
    const email = `gami-adm-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: u!.id, role: UserRole.ADMIN, status: 'APPROVED', approvedAt: new Date() },
    });
    return { token: await login(email) };
  };

  const seedCompleted = async (clientId: string, proId: string, amount: string) => {
    const start = new Date('2026-08-01T16:00:00.000Z');
    return prisma.appointment.create({
      data: {
        clientId,
        professionalId: proId,
        startDatetime: start,
        endDatetime: new Date(start.getTime() + 60 * 60_000),
        totalDurationMin: 60,
        totalAmount: amount,
        status: 'COMPLETED',
        qrCode: randomUUID(),
        confirmationCode: randomUUID(),
      },
    });
  };

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
    gami = app.get(GamificationService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  // ----------------------------------------------------------- ganar puntos

  it('acredita puntos al completar (1 pt/ARS100) e es idempotente', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedCompleted(client.clientId, pro.proId, '5000.00');

    await gami.awardForAppointment(appt.id);
    // Idempotente: un segundo award no duplica.
    await gami.awardForAppointment(appt.id);

    const me = await request(http).get('/gamification/me').set(auth(client.token)).expect(200);
    expect(me.body.pointsBalance).toBe(50); // floor(5000/100) * 1.0
    expect(me.body.level).toBe('BRONZE');

    const tx = await prisma.pointsTransaction.findMany({
      where: { clientId: client.clientId, reason: 'EARNED_APPOINTMENT' },
    });
    expect(tx).toHaveLength(1);
    expect(tx[0].balanceAfter).toBe(50);
  });

  it('no acredita por debajo del ticket mínimo (ARS 2000)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedCompleted(client.clientId, pro.proId, '1000.00');
    await gami.awardForAppointment(appt.id);
    const me = await request(http).get('/gamification/me').set(auth(client.token)).expect(200);
    expect(me.body.pointsBalance).toBe(0);
  });

  it('no acredita a un cliente con demasiados no-shows (bloqueo anti-farming)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    await prisma.clientProfile.update({
      where: { id: client.clientId },
      data: { noShowCount: 5 },
    });
    const appt = await seedCompleted(client.clientId, pro.proId, '5000.00');
    await gami.awardForAppointment(appt.id);
    const me = await request(http).get('/gamification/me').set(auth(client.token)).expect(200);
    expect(me.body.pointsBalance).toBe(0);
  });

  it('no acredita en self-dealing (mismo usuario cliente y profesional)', async () => {
    const client = await makeClient();
    // el MISMO usuario también es profesional
    const proProfile = await prisma.professionalProfile.create({
      data: { userId: client.userId, publicSlug: `self-${randomUUID()}` },
    });
    const appt = await seedCompleted(client.clientId, proProfile.id, '5000.00');
    await gami.awardForAppointment(appt.id);
    const me = await request(http).get('/gamification/me').set(auth(client.token)).expect(200);
    expect(me.body.pointsBalance).toBe(0);
  });

  it('sube de nivel a SILVER tras 3 turnos completados', async () => {
    const client = await makeClient();
    const pro = await makePro();
    for (let i = 0; i < 3; i += 1) {
      const appt = await seedCompleted(client.clientId, pro.proId, '5000.00');
      await gami.awardForAppointment(appt.id);
    }
    const me = await request(http).get('/gamification/me').set(auth(client.token)).expect(200);
    expect(me.body.level).toBe('SILVER');
    expect(me.body.completedLast12mo).toBe(3);
    expect(me.body.pointsBalance).toBe(150); // 3 × 50 (ganados en BRONZE antes de subir)
  });

  // ---------------------------------------------------- recompensas + canje

  it('admin crea recompensa; cliente canjea gastando puntos; saldo insuficiente → 400', async () => {
    const admin = await makeAdmin();
    const reward = await request(http)
      .post('/gamification/admin/rewards')
      .set(auth(admin.token))
      .send({ name: 'ARS 1000 off', pointsCost: 50, rewardType: 'DISCOUNT_FIXED', value: 1000 })
      .expect(201);

    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedCompleted(client.clientId, pro.proId, '5000.00');
    await gami.awardForAppointment(appt.id); // +50 pts

    // catálogo visible
    const catalog = await request(http)
      .get('/gamification/rewards')
      .set(auth(client.token))
      .expect(200);
    expect(catalog.body.some((r: { id: string }) => r.id === reward.body.id)).toBe(true);

    const redeemed = await request(http)
      .post(`/gamification/rewards/${reward.body.id}/redeem`)
      .set(auth(client.token))
      .expect(201);
    expect(redeemed.body.pointsSpent).toBe(50);
    expect(redeemed.body.expiresAt).toBeTruthy();

    const me = await request(http).get('/gamification/me').set(auth(client.token)).expect(200);
    expect(me.body.pointsBalance).toBe(0);

    // segundo canje sin saldo → 400
    await request(http)
      .post(`/gamification/rewards/${reward.body.id}/redeem`)
      .set(auth(client.token))
      .expect(400);

    const mine = await request(http)
      .get('/gamification/me/redemptions')
      .set(auth(client.token))
      .expect(200);
    expect(mine.body).toHaveLength(1);
  });

  it('DISCOUNT_FIXED sin value (o value 0) → 400; un no-admin no puede crear (403)', async () => {
    const admin = await makeAdmin();
    await request(http)
      .post('/gamification/admin/rewards')
      .set(auth(admin.token))
      .send({ name: 'Malo', pointsCost: 10, rewardType: 'DISCOUNT_FIXED' })
      .expect(400);
    // value 0 también es inválido
    await request(http)
      .post('/gamification/admin/rewards')
      .set(auth(admin.token))
      .send({ name: 'Cero', pointsCost: 10, rewardType: 'DISCOUNT_FIXED', value: 0 })
      .expect(400);

    const client = await makeClient();
    await request(http)
      .post('/gamification/admin/rewards')
      .set(auth(client.token))
      .send({ name: 'Hack', pointsCost: 10, rewardType: 'DISCOUNT_FIXED', value: 100 })
      .expect(403);
  });

  // --------------------------------------------------------------- ruleta

  it('la ruleta está deshabilitada por default (403)', async () => {
    const client = await makeClient();
    await request(http).post('/gamification/wheel/spin').set(auth(client.token)).expect(403);
  });

  // -------------------------------------------------------------- pasivo

  it('reporte de pasivo (admin)', async () => {
    const admin = await makeAdmin();
    const rep = await request(http)
      .get('/gamification/admin/liability')
      .set(auth(admin.token))
      .expect(200);
    expect(rep.body).toHaveProperty('outstandingPoints');
    expect(rep.body).toHaveProperty('estimatedLiabilityArs');
    expect(rep.body.pointValueArs).toBe(4);
  });
});
