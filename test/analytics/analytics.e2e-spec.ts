import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 8 — Analytics. Dashboards de dueño / profesional / plataforma, agregados en vivo desde
 * booking. Verifica los números, el scope por objeto (cada dueño/pro ve lo suyo) y el rol.
 */
describe('Analytics (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = (email: string) =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'A', lastName: 'N' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeWithRole = async (role: UserRole) => {
    const email = `an-${String(role).toLowerCase()}-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    if (role !== UserRole.CLIENT) {
      await prisma.userRoleAssignment.create({
        data: { userId: u!.id, role, status: 'APPROVED', approvedAt: new Date() },
      });
    }
    return { email, userId: u!.id, token: await login(email) };
  };

  const recent = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000);

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('owner overview: reservas completadas, ingreso de alquiler y desglose por venue', async () => {
    const owner = await makeWithRole(UserRole.OWNER);
    const ownerProfile = await prisma.ownerProfile.create({
      data: { userId: owner.userId, businessName: 'Biz' },
    });
    const venue = await prisma.venue.create({
      data: { ownerId: ownerProfile.id, name: `V-${randomUUID()}`, address: 'Dir', city: 'CABA', lat: -34.6, lng: -58.38 },
    });
    const space = await prisma.space.create({
      data: { venueId: venue.id, name: 'Chair', spaceType: 'CHAIR', basePriceHour: '1000.00' },
    });
    const pro = await makeWithRole(UserRole.PROFESSIONAL);
    const proProfile = await prisma.professionalProfile.create({
      data: { userId: pro.userId, publicSlug: `anpro-${randomUUID()}` },
    });
    await prisma.spaceBooking.create({
      data: {
        spaceId: space.id,
        professionalId: proProfile.id,
        startDatetime: recent(3),
        endDatetime: recent(1),
        bookedHours: '2.00',
        actualHours: '2.00',
        pricePerHour: '1000.00',
        totalAmount: '2000.00',
        status: 'COMPLETED',
      },
    });

    const res = await request(http).get('/analytics/owner').set(auth(owner.token)).expect(200);
    expect(res.body.totalBookings).toBe(1);
    expect(res.body.grossRentalRevenue).toBe(2000);
    expect(res.body.rentalHours).toBe(2);
    expect(res.body.venues).toHaveLength(1);
    expect(res.body.venues[0].grossRevenue).toBe(2000);

    // Otro dueño no ve los datos del primero (scope por objeto).
    const owner2 = await makeWithRole(UserRole.OWNER);
    await prisma.ownerProfile.create({ data: { userId: owner2.userId, businessName: 'Biz2' } });
    const res2 = await request(http).get('/analytics/owner').set(auth(owner2.token)).expect(200);
    expect(res2.body.totalBookings).toBe(0);
  });

  it('professional overview: turnos completados, valor de servicio y comisión estimada', async () => {
    const pro = await makeWithRole(UserRole.PROFESSIONAL);
    const proProfile = await prisma.professionalProfile.create({
      data: { userId: pro.userId, publicSlug: `anpro2-${randomUUID()}` },
    });
    const clientUser = await prisma.user.create({
      data: { email: `ancli-${randomUUID()}@flexwi.test`, firstName: 'C', lastName: 'L', clientProfile: { create: {} } },
      include: { clientProfile: true },
    });
    for (let i = 0; i < 2; i += 1) {
      await prisma.appointment.create({
        data: {
          clientId: clientUser.clientProfile!.id,
          professionalId: proProfile.id,
          startDatetime: recent(5),
          endDatetime: recent(4),
          totalDurationMin: 60,
          totalAmount: '5000.00',
          status: 'COMPLETED',
          qrCode: randomUUID(),
          confirmationCode: randomUUID(),
        },
      });
    }

    const res = await request(http)
      .get('/analytics/professional')
      .set(auth(pro.token))
      .expect(200);
    expect(res.body.completedAppointments).toBe(2);
    expect(res.body.grossServiceValue).toBe(10000);
    expect(res.body.estimatedCommission).toBe(1500); // 10000 * 0.15
    expect(res.body.estimatedNet).toBe(8500);
  });

  it('admin overview: panorama con usuarios, dinero estimado y colas', async () => {
    const admin = await makeWithRole(UserRole.ADMIN);
    const res = await request(http).get('/analytics/admin').set(auth(admin.token)).expect(200);
    expect(res.body.users).toHaveProperty('byStatus');
    expect(res.body.money).toHaveProperty('serviceGmv');
    expect(res.body.queues).toHaveProperty('pendingKycDocuments');
    expect(res.body.loyalty).toHaveProperty('outstandingPoints');
  });

  it('control de rol: un CLIENT no accede a /analytics/owner ni /analytics/admin (403)', async () => {
    const client = await makeWithRole(UserRole.CLIENT);
    await request(http).get('/analytics/owner').set(auth(client.token)).expect(403);
    await request(http).get('/analytics/admin').set(auth(client.token)).expect(403);
  });
});
