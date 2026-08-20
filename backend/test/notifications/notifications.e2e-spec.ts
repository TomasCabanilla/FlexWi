import { INestApplication } from '@nestjs/common';
import { NotificationType, PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 7 — Notificaciones: feed in-app (listar / no leídas / marcar leídas), gestión de
 * device tokens FCM (idempotente, scope por usuario) y cableado en una transición de turno
 * (request → el profesional recibe APPOINTMENT_REQUEST).
 */
describe('Notificaciones (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = (email: string) =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Noti', lastName: 'User' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeUser = async () => {
    const email = `noti-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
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

  // ----------------------------------------------------------- device tokens

  it('registra un device token (idempotente), lo lista sin exponerlo y lo da de baja', async () => {
    const user = await makeUser();
    const token = `fcm-${randomUUID()}`;

    await request(http)
      .post('/notifications/devices')
      .set(auth(user.token))
      .send({ deviceToken: token, platform: 'ANDROID' })
      .expect(201);

    // Re-registrar el MISMO token no duplica (unique en DB → upsert).
    await request(http)
      .post('/notifications/devices')
      .set(auth(user.token))
      .send({ deviceToken: token, platform: 'ANDROID' })
      .expect(201);

    const list = await request(http)
      .get('/notifications/devices')
      .set(auth(user.token))
      .expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].platform).toBe('ANDROID');
    // No se expone el token crudo.
    expect(JSON.stringify(list.body)).not.toContain(token);

    await request(http)
      .delete('/notifications/devices')
      .set(auth(user.token))
      .send({ deviceToken: token })
      .expect(200);

    const after = await request(http)
      .get('/notifications/devices')
      .set(auth(user.token))
      .expect(200);
    expect(after.body).toHaveLength(0);
  });

  it('rechaza un device token demasiado corto (400)', async () => {
    const user = await makeUser();
    await request(http)
      .post('/notifications/devices')
      .set(auth(user.token))
      .send({ deviceToken: 'corto', platform: 'ANDROID' })
      .expect(400);
  });

  it('un token reasignado pasa al usuario nuevo y se desactiva en el anterior', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const token = `fcm-${randomUUID()}`;

    await request(http)
      .post('/notifications/devices')
      .set(auth(a.token))
      .send({ deviceToken: token, platform: 'IOS' })
      .expect(201);
    // El mismo dispositivo ahora lo usa B (logout→login).
    await request(http)
      .post('/notifications/devices')
      .set(auth(b.token))
      .send({ deviceToken: token, platform: 'IOS' })
      .expect(201);

    const aList = await request(http).get('/notifications/devices').set(auth(a.token)).expect(200);
    const bList = await request(http).get('/notifications/devices').set(auth(b.token)).expect(200);
    expect(aList.body).toHaveLength(0);
    expect(bList.body).toHaveLength(1);
  });

  // ------------------------------------------------------------- feed in-app

  it('lista el feed, cuenta no leídas, marca una y todas como leídas', async () => {
    const user = await makeUser();
    await prisma.notification.createMany({
      data: [
        { userId: user.userId, type: NotificationType.GENERIC, title: 'Uno', body: 'b1' },
        { userId: user.userId, type: NotificationType.GENERIC, title: 'Dos', body: 'b2' },
        { userId: user.userId, type: NotificationType.GENERIC, title: 'Tres', body: 'b3' },
      ],
    });

    const feed = await request(http).get('/notifications').set(auth(user.token)).expect(200);
    expect(feed.body.items).toHaveLength(3);

    const count = await request(http)
      .get('/notifications/unread-count')
      .set(auth(user.token))
      .expect(200);
    expect(count.body.count).toBe(3);

    const firstId = feed.body.items[0].id;
    await request(http)
      .post(`/notifications/${firstId}/read`)
      .set(auth(user.token))
      .expect(201);

    const count2 = await request(http)
      .get('/notifications/unread-count')
      .set(auth(user.token))
      .expect(200);
    expect(count2.body.count).toBe(2);

    // Solo no leídas
    const unread = await request(http)
      .get('/notifications?unread=true')
      .set(auth(user.token))
      .expect(200);
    expect(unread.body.items).toHaveLength(2);

    const readAll = await request(http)
      .post('/notifications/read-all')
      .set(auth(user.token))
      .expect(201);
    expect(readAll.body.updated).toBe(2);

    const count3 = await request(http)
      .get('/notifications/unread-count')
      .set(auth(user.token))
      .expect(200);
    expect(count3.body.count).toBe(0);
  });

  it('no se puede marcar leída la notificación de otro usuario (404)', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const n = await prisma.notification.create({
      data: { userId: a.userId, type: NotificationType.GENERIC, title: 'priv', body: 'x' },
    });
    await request(http).post(`/notifications/${n.id}/read`).set(auth(b.token)).expect(404);
    // sigue sin leer para A
    const row = await prisma.notification.findUnique({ where: { id: n.id } });
    expect(row!.isRead).toBe(false);
  });

  it('paginación por cursor', async () => {
    const user = await makeUser();
    await prisma.notification.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({
        userId: user.userId,
        type: NotificationType.GENERIC,
        title: `n${i}`,
        body: 'b',
      })),
    });
    const page1 = await request(http)
      .get('/notifications?limit=2')
      .set(auth(user.token))
      .expect(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(http)
      .get(`/notifications?limit=2&cursor=${page1.body.nextCursor}`)
      .set(auth(user.token))
      .expect(200);
    expect(page2.body.items).toHaveLength(2);
    // sin solapamiento entre páginas
    const ids1 = page1.body.items.map((n: { id: string }) => n.id);
    const ids2 = page2.body.items.map((n: { id: string }) => n.id);
    expect(ids1.filter((id: string) => ids2.includes(id))).toHaveLength(0);
  });

  // ----------------------------------------------- cableado en transición de turno

  it('al pedir un turno, el profesional recibe una notificación APPOINTMENT_REQUEST', async () => {
    // pro con servicio
    const proEmail = `pro-noti-${randomUUID()}@flexwi.test`;
    await register(proEmail);
    const proUser = await prisma.user.findUnique({ where: { email: proEmail } });
    await prisma.userRoleAssignment.create({
      data: { userId: proUser!.id, role: UserRole.PROFESSIONAL, status: 'APPROVED', approvedAt: new Date() },
    });
    const proProfile = await prisma.professionalProfile.create({
      data: { userId: proUser!.id, publicSlug: `pro-noti-${randomUUID()}` },
    });
    const svc = await prisma.professionalService.create({
      data: { professionalId: proProfile.id, name: 'Corte', durationMin: 60, price: '2000.00' },
    });

    const client = await makeUser();
    await request(http)
      .post('/appointments')
      .set(auth(client.token))
      .send({
        professionalId: proProfile.id,
        serviceIds: [svc.id],
        startDatetime: '2026-09-01T16:00:00.000Z',
        clientRefLatitude: -34.6,
        clientRefLongitude: -58.38,
      })
      .expect(201);

    const proFeed = await prisma.notification.findMany({
      where: { userId: proUser!.id, type: NotificationType.APPOINTMENT_REQUEST },
    });
    expect(proFeed.length).toBe(1);
    expect(proFeed[0].relatedEntity).toBe('Appointment');
  });
});
