import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 3: gestión de venues/espacios (owner-scoped) y el cálculo de espacios libres para un
 * horario, cruzando disponibilidad semanal (con timezone del venue), excepciones y reservas.
 * Venue tz = America/Argentina/Buenos_Aires (UTC-3). 2026-07-01 16:00Z = 13:00 local.
 */
describe('Venues, Espacios & Disponibilidad (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  let seq = 0;

  // ventana "abierta": 16:00–17:00Z = 13:00–14:00 local (dentro de 09:00–18:00)
  const OPEN_START = '2026-07-01T16:00:00.000Z';
  const OPEN_END = '2026-07-01T17:00:00.000Z';
  // ventana "fuera de horario": 23:00–23:30Z = 20:00–20:30 local (después de cerrar)
  const LATE_START = '2026-07-01T23:00:00.000Z';
  const LATE_END = '2026-07-01T23:30:00.000Z';

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const makeOwner = async () => {
    seq += 1;
    const email = `v${seq}-${Date.now()}@flexwi.test`;
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Own', lastName: `Er${seq}` })
      .expect(201);
    const user = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: user!.id, role: UserRole.OWNER, status: 'APPROVED', approvedAt: new Date() },
    });
    const res = await request(http).post('/auth/login').send({ email, password }).expect(200);
    const token = res.body.accessToken as string;
    await request(http)
      .post('/owners/me')
      .set(auth(token))
      .send({ businessName: `Biz ${seq}` })
      .expect(201);
    return { token, userId: user!.id };
  };

  const createVenueWithSpace = async (token: string, openTime = '09:00', closeTime = '18:00') => {
    const venue = await request(http)
      .post('/venues')
      .set(auth(token))
      .send({ name: 'Local Centro', address: 'Av 1', city: 'CABA', lat: -34.6, lng: -58.38 })
      .expect(201);
    const space = await request(http)
      .post(`/venues/${venue.body.id}/spaces`)
      .set(auth(token))
      .send({ name: 'Sillón 1', spaceType: 'CHAIR', basePriceHour: '1500.00' })
      .expect(201);
    // disponibilidad todos los días en la ventana dada
    const slots = Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      openTime,
      closeTime,
    }));
    await request(http)
      .put(`/spaces/${space.body.id}/availability`)
      .set(auth(token))
      .send({ slots })
      .expect(200);
    return { venueId: venue.body.id, spaceId: space.body.id };
  };

  const queryAvailable = async (token: string, venueId: string, start: string, end: string) => {
    const res = await request(http)
      .get('/availability/spaces')
      .query({ start, end, venueId })
      .set(auth(token))
      .expect(200);
    return res.body as Array<{ spaceId: string }>;
  };

  it('owner crea venue + espacio + disponibilidad; query devuelve el espacio libre', async () => {
    const owner = await makeOwner();
    const { venueId, spaceId } = await createVenueWithSpace(owner.token);

    const inWindow = await queryAvailable(owner.token, venueId, OPEN_START, OPEN_END);
    expect(inWindow.map((s) => s.spaceId)).toContain(spaceId);
  });

  it('fuera del horario semanal → el espacio NO aparece', async () => {
    const owner = await makeOwner();
    const { venueId, spaceId } = await createVenueWithSpace(owner.token);

    const late = await queryAvailable(owner.token, venueId, LATE_START, LATE_END);
    expect(late.map((s) => s.spaceId)).not.toContain(spaceId);
  });

  it('con una reserva que solapa → el espacio NO aparece (cruza reservas)', async () => {
    const owner = await makeOwner();
    const { venueId, spaceId } = await createVenueWithSpace(owner.token);

    // está libre antes de reservar
    const before = await queryAvailable(owner.token, venueId, OPEN_START, OPEN_END);
    expect(before.map((s) => s.spaceId)).toContain(spaceId);

    // creamos un profesional y una reserva CONFIRMED que solapa la ventana
    const proUser = await prisma.user.create({
      data: {
        email: `pro-${seq}-${Date.now()}@flexwi.test`,
        firstName: 'P',
        lastName: 'Ro',
        professionalProfile: { create: { publicSlug: `pro-${seq}-${Date.now()}` } },
      },
      include: { professionalProfile: true },
    });
    await prisma.spaceBooking.create({
      data: {
        spaceId,
        professionalId: proUser.professionalProfile!.id,
        startDatetime: new Date(OPEN_START),
        endDatetime: new Date(OPEN_END),
        bookedHours: 1,
        pricePerHour: '1500.00',
        totalAmount: '1500.00',
        status: 'CONFIRMED',
      },
    });

    const after = await queryAvailable(owner.token, venueId, OPEN_START, OPEN_END);
    expect(after.map((s) => s.spaceId)).not.toContain(spaceId);
  });

  it('con una excepción de fecha cerrada → el espacio NO aparece', async () => {
    const owner = await makeOwner();
    const { venueId, spaceId } = await createVenueWithSpace(owner.token);

    await request(http)
      .post(`/spaces/${spaceId}/exceptions`)
      .set(auth(owner.token))
      .send({ exceptionDate: '2026-07-01', isAvailable: false, reason: 'feriado' })
      .expect(201);

    const res = await queryAvailable(owner.token, venueId, OPEN_START, OPEN_END);
    expect(res.map((s) => s.spaceId)).not.toContain(spaceId);
  });

  it('autorización a nivel objeto: otro dueño no puede crear espacio en mi venue (403)', async () => {
    const owner1 = await makeOwner();
    const venue = await request(http)
      .post('/venues')
      .set(auth(owner1.token))
      .send({ name: 'V1', address: 'A', city: 'CABA', lat: -34.6, lng: -58.38 })
      .expect(201);

    const owner2 = await makeOwner();
    await request(http)
      .post(`/venues/${venue.body.id}/spaces`)
      .set(auth(owner2.token))
      .send({ name: 'Hack', spaceType: 'CHAIR', basePriceHour: '1.00' })
      .expect(403);
  });
});
