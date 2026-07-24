import { INestApplication } from '@nestjs/common';
import { NotificationType, PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 7 — Reseñas + favoritos. Reseña post-turno (solo COMPLETED, una por turno, del cliente
 * dueño), recálculo del rating del profesional, respuesta del pro (object-level), listado
 * público (sin PII más allá del nombre de pila) y favoritos idempotentes.
 */
describe('Reseñas & favoritos (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = (email: string, firstName = 'Cli') =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName, lastName: 'Tester' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeClient = async (firstName = 'Cli') => {
    const email = `rev-cli-${randomUUID()}@flexwi.test`;
    await register(email, firstName);
    const u = await prisma.user.findUnique({ where: { email } });
    const client = await prisma.clientProfile.findUnique({ where: { userId: u!.id } });
    return { email, userId: u!.id, clientId: client!.id, token: await login(email) };
  };

  const makePro = async () => {
    const email = `rev-pro-${randomUUID()}@flexwi.test`;
    await register(email, 'Profe');
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: u!.id, role: UserRole.PROFESSIONAL, status: 'APPROVED', approvedAt: new Date() },
    });
    const slug = `rev-pro-${randomUUID()}`;
    const profile = await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: slug },
    });
    return { email, userId: u!.id, proId: profile.id, slug, token: await login(email) };
  };

  const seedAppointment = async (
    clientId: string,
    proId: string,
    status: 'COMPLETED' | 'CONFIRMED',
  ) => {
    const start = new Date('2026-08-01T16:00:00.000Z');
    return prisma.appointment.create({
      data: {
        clientId,
        professionalId: proId,
        startDatetime: start,
        endDatetime: new Date(start.getTime() + 60 * 60_000),
        totalDurationMin: 60,
        totalAmount: '2000.00',
        status,
        qrCode: randomUUID(),
        confirmationCode: randomUUID(),
      },
    });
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

  it('cliente reseña un turno completado; recalcula rating; aparece en el listado público + notifica al pro', async () => {
    const client = await makeClient('Ana');
    const pro = await makePro();
    const appt = await seedAppointment(client.clientId, pro.proId, 'COMPLETED');

    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 5, comment: 'Excelente' })
      .expect(201);

    const proRow = await prisma.professionalProfile.findUnique({ where: { id: pro.proId } });
    expect(Number(proRow!.averageRating)).toBe(5);
    expect(proRow!.totalReviews).toBe(1);

    const pub = await request(http).get(`/professionals/${pro.slug}/reviews`).expect(200);
    expect(pub.body.summary.totalReviews).toBe(1);
    expect(pub.body.items).toHaveLength(1);
    expect(pub.body.items[0].rating).toBe(5);
    expect(pub.body.items[0].clientFirstName).toBe('Ana');
    // No filtra PII de contacto.
    expect(JSON.stringify(pub.body)).not.toContain(client.email);

    const notif = await prisma.notification.findMany({
      where: { userId: pro.userId, type: NotificationType.REVIEW },
    });
    expect(notif.length).toBe(1);
  });

  it('no se puede reseñar dos veces el mismo turno (409)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedAppointment(client.clientId, pro.proId, 'COMPLETED');
    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 4 })
      .expect(201);
    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 1 })
      .expect(409);
  });

  it('no se puede reseñar un turno no completado (400)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedAppointment(client.clientId, pro.proId, 'CONFIRMED');
    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 5 })
      .expect(400);
  });

  it('un cliente ajeno no puede reseñar el turno de otro (403)', async () => {
    const owner = await makeClient();
    const intruder = await makeClient();
    const pro = await makePro();
    const appt = await seedAppointment(owner.clientId, pro.proId, 'COMPLETED');
    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(intruder.token))
      .send({ rating: 5 })
      .expect(403);
  });

  it('rating inválido → 400', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedAppointment(client.clientId, pro.proId, 'COMPLETED');
    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 6 })
      .expect(400);
  });

  it('promedia varias reseñas del profesional', async () => {
    const pro = await makePro();
    const c1 = await makeClient();
    const c2 = await makeClient();
    const a1 = await seedAppointment(c1.clientId, pro.proId, 'COMPLETED');
    const a2 = await seedAppointment(c2.clientId, pro.proId, 'COMPLETED');
    await request(http)
      .post(`/appointments/${a1.id}/review`)
      .set(auth(c1.token))
      .send({ rating: 5 })
      .expect(201);
    await request(http)
      .post(`/appointments/${a2.id}/review`)
      .set(auth(c2.token))
      .send({ rating: 3 })
      .expect(201);
    const proRow = await prisma.professionalProfile.findUnique({ where: { id: pro.proId } });
    expect(Number(proRow!.averageRating)).toBe(4); // (5+3)/2
    expect(proRow!.totalReviews).toBe(2);
  });

  it('el profesional responde su reseña; otro pro no puede (403)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const otherPro = await makePro();
    const appt = await seedAppointment(client.clientId, pro.proId, 'COMPLETED');
    const review = await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 4, comment: 'Bien' })
      .expect(201);

    // reply vacío → 400
    await request(http)
      .post(`/reviews/${review.body.id}/reply`)
      .set(auth(pro.token))
      .send({ reply: '' })
      .expect(400);

    await request(http)
      .post(`/reviews/${review.body.id}/reply`)
      .set(auth(otherPro.token))
      .send({ reply: 'Gracias' })
      .expect(403);

    await request(http)
      .post(`/reviews/${review.body.id}/reply`)
      .set(auth(pro.token))
      .send({ reply: '¡Gracias por tu visita!' })
      .expect(201);

    const pub = await request(http).get(`/professionals/${pro.slug}/reviews`).expect(200);
    expect(pub.body.items[0].reply).toBe('¡Gracias por tu visita!');
  });

  it('reseña privada no aparece en el listado público pero sí cuenta para el rating', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const appt = await seedAppointment(client.clientId, pro.proId, 'COMPLETED');
    await request(http)
      .post(`/appointments/${appt.id}/review`)
      .set(auth(client.token))
      .send({ rating: 2, isPublic: false })
      .expect(201);
    const pub = await request(http).get(`/professionals/${pro.slug}/reviews`).expect(200);
    expect(pub.body.items).toHaveLength(0);
    expect(pub.body.summary.totalReviews).toBe(1); // cuenta igual
  });

  it('getOne: el profesional no ve coords ni códigos del cliente; el cliente sí', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const start = new Date('2026-08-02T16:00:00.000Z');
    const appt = await prisma.appointment.create({
      data: {
        clientId: client.clientId,
        professionalId: pro.proId,
        startDatetime: start,
        endDatetime: new Date(start.getTime() + 60 * 60_000),
        totalDurationMin: 60,
        totalAmount: '2000.00',
        status: 'CONFIRMED',
        clientRefLatitude: -34.6,
        clientRefLongitude: -58.38,
        qrCode: randomUUID(),
        confirmationCode: randomUUID(),
      },
    });

    const asPro = await request(http)
      .get(`/appointments/${appt.id}`)
      .set(auth(pro.token))
      .expect(200);
    expect(asPro.body.clientRefLatitude).toBeUndefined();
    expect(asPro.body.clientRefLongitude).toBeUndefined();
    expect(asPro.body.qrCode).toBeUndefined();
    expect(asPro.body.confirmationCode).toBeUndefined();

    const asClient = await request(http)
      .get(`/appointments/${appt.id}`)
      .set(auth(client.token))
      .expect(200);
    expect(asClient.body.qrCode).toBeTruthy();
    expect(Number(asClient.body.clientRefLatitude)).toBe(-34.6);
  });

  // ------------------------------------------------------------- favoritos

  it('agrega un favorito (idempotente), lo lista y lo quita', async () => {
    const client = await makeClient();
    const pro = await makePro();

    await request(http)
      .post(`/professionals/${pro.slug}/favorites`)
      .set(auth(client.token))
      .expect(201);
    // idempotente
    await request(http)
      .post(`/professionals/${pro.slug}/favorites`)
      .set(auth(client.token))
      .expect(201);

    const list = await request(http).get('/me/favorites').set(auth(client.token)).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].slug).toBe(pro.slug);

    await request(http)
      .delete(`/professionals/${pro.slug}/favorites`)
      .set(auth(client.token))
      .expect(200);
    const after = await request(http).get('/me/favorites').set(auth(client.token)).expect(200);
    expect(after.body).toHaveLength(0);
  });
});
