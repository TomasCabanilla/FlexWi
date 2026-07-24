import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 8 — Admin. Gestión de usuarios (suspender/reactivar con kill de sesión inmediato),
 * guards anti-escalada, búsqueda de AuditLog y triage de disputas. Todo gateado por ADMIN.
 */
describe('Admin (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = (email: string) =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Adm', lastName: 'Test' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeUser = async (role?: UserRole) => {
    const email = `adm-${String(role ?? 'cli').toLowerCase()}-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    if (role && role !== UserRole.CLIENT) {
      await prisma.userRoleAssignment.create({
        data: { userId: u!.id, role, status: 'APPROVED', approvedAt: new Date() },
      });
    }
    return { email, userId: u!.id, token: await login(email) };
  };

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('lista y detalle de usuarios (sin passwordHash ni dni); búsqueda por email', async () => {
    const admin = await makeUser(UserRole.ADMIN);
    const victim = await makeUser(UserRole.CLIENT);

    const list = await request(http)
      .get(`/admin/users?q=${encodeURIComponent(victim.email)}`)
      .set(auth(admin.token))
      .expect(200);
    expect(list.body.items.some((u: { id: string }) => u.id === victim.userId)).toBe(true);
    expect(JSON.stringify(list.body)).not.toContain('passwordHash');

    const detail = await request(http)
      .get(`/admin/users/${victim.userId}`)
      .set(auth(admin.token))
      .expect(200);
    expect(detail.body.passwordHash).toBeUndefined();
    expect(detail.body.dni).toBeUndefined();
    expect(detail.body.stats).toHaveProperty('noShowCount');
  });

  it('suspende una cuenta y mata su sesión al instante; reactiva y vuelve a entrar', async () => {
    const admin = await makeUser(UserRole.ADMIN);
    const victim = await makeUser(UserRole.CLIENT);

    // token válido antes
    await request(http).get('/users/me').set(auth(victim.token)).expect(200);

    await request(http)
      .post(`/admin/users/${victim.userId}/suspend`)
      .set(auth(admin.token))
      .send({ reason: 'abuso reportado' })
      .expect(201);

    // el token viejo queda invalidado al instante (status SUSPENDED + tokenVersion bump)
    await request(http).get('/users/me').set(auth(victim.token)).expect(401);
    // y no puede re-loguear (assertUsable → 403 cuenta no disponible)
    await request(http).post('/auth/login').send({ email: victim.email, password }).expect(403);
    expect((await prisma.user.findUnique({ where: { id: victim.userId } }))!.status).toBe('SUSPENDED');

    // reactivar → puede volver a entrar
    await request(http)
      .post(`/admin/users/${victim.userId}/reactivate`)
      .set(auth(admin.token))
      .expect(201);
    const fresh = await login(victim.email);
    await request(http).get('/users/me').set(auth(fresh)).expect(200);

    // queda auditado
    const audit = await request(http)
      .get(`/admin/audit-log?entityType=User&entityId=${victim.userId}`)
      .set(auth(admin.token))
      .expect(200);
    expect(audit.body.items.some((a: { action: string }) => a.action === 'USER_SUSPENDED')).toBe(true);
  });

  it('guards anti-escalada: no auto-suspensión ni suspender a otro admin (403)', async () => {
    const admin = await makeUser(UserRole.ADMIN);
    const admin2 = await makeUser(UserRole.ADMIN);

    await request(http)
      .post(`/admin/users/${admin.userId}/suspend`)
      .set(auth(admin.token))
      .send({ reason: 'self' })
      .expect(403);

    await request(http)
      .post(`/admin/users/${admin2.userId}/suspend`)
      .set(auth(admin.token))
      .send({ reason: 'otro admin' })
      .expect(403);
  });

  it('disputas abiertas para triage', async () => {
    const admin = await makeUser(UserRole.ADMIN);
    const owner = await makeUser(UserRole.OWNER);
    const ownerProfile = await prisma.ownerProfile.create({
      data: { userId: owner.userId, businessName: 'BizD' },
    });
    const venue = await prisma.venue.create({
      data: { ownerId: ownerProfile.id, name: `VD-${randomUUID()}`, address: 'Dir', city: 'CABA', lat: -34.6, lng: -58.38 },
    });
    const space = await prisma.space.create({
      data: { venueId: venue.id, name: 'Chair', spaceType: 'CHAIR', basePriceHour: '1000.00' },
    });
    const pro = await makeUser(UserRole.PROFESSIONAL);
    const proProfile = await prisma.professionalProfile.create({
      data: { userId: pro.userId, publicSlug: `admpro-${randomUUID()}` },
    });
    const booking = await prisma.spaceBooking.create({
      data: {
        spaceId: space.id,
        professionalId: proProfile.id,
        startDatetime: new Date(Date.now() - 7_200_000),
        endDatetime: new Date(Date.now() - 3_600_000),
        bookedHours: '1.00',
        pricePerHour: '1000.00',
        totalAmount: '1000.00',
        status: 'COMPLETED',
        disputeStatus: 'OPEN',
      },
    });

    const res = await request(http).get('/admin/disputes').set(auth(admin.token)).expect(200);
    expect(res.body.some((d: { id: string }) => d.id === booking.id)).toBe(true);
  });

  it('un no-admin no entra a ningún endpoint de admin (403)', async () => {
    const client = await makeUser(UserRole.CLIENT);
    await request(http).get('/admin/users').set(auth(client.token)).expect(403);
    await request(http).get('/admin/audit-log').set(auth(client.token)).expect(403);
    await request(http).get('/admin/disputes').set(auth(client.token)).expect(403);
  });
});
