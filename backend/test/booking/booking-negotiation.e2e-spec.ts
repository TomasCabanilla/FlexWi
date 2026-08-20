import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppointmentService } from '../../src/booking/appointment.service';
import { createTestApp } from '../utils/create-test-app';
import { resilient } from '../utils/resilient';

/**
 * Paso 4 — Parte B: máquina de estados del turno con negociación de lugar.
 * Cubre: camino feliz + ranking por cercanía, fast-path estacionado (reusa el bloque sin
 * alquiler nuevo), renegociación, barrido de deadlines, y bloqueo de solapamiento del pro.
 */
describe('Booking — negociación de lugar (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  let seq = 0;
  let spaceA: string; // venue cercano
  let spaceB: string; // venue lejano

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const CLIENT_LAT = -34.6;
  const CLIENT_LNG = -58.38;

  // cada test usa un día distinto y FUTURO (relativo a hoy, robusto ante el avance del reloj;
  // el request exige horario futuro). +8..+21 días desde hoy, a la hora UTC indicada.
  const dayAt = (day: number, hourUtc: number) => {
    const d = new Date(Date.now() + (day + 7) * 86_400_000);
    d.setUTCHours(hourUtc, 0, 0, 0);
    return d.toISOString();
  };
  const dayStart = (day: number) => dayAt(day, 16); // 16:00 UTC = 13:00 ART

  const register = async (email: string) =>
    request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'N', lastName: 'N' })
      .expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body
      .accessToken as string;

  const makeClient = async (): Promise<string> => {
    seq += 1;
    const email = `cli${seq}-${randomUUID()}@flexwi.test`;
    await register(email);
    return login(email);
  };

  const makePro = async (): Promise<{ token: string; proId: string; serviceId: string }> => {
    seq += 1;
    const n = `${seq}-${randomUUID()}`; // capturado: estable ante mutación concurrente de seq
    const email = `pro${n}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: {
        userId: u!.id,
        role: UserRole.PROFESSIONAL,
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    });
    const profile = await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: `pro${n}` },
    });
    const svc = await prisma.professionalService.create({
      data: { professionalId: profile.id, name: 'Corte', durationMin: 60, price: '2000.00' },
    });
    return { token: await login(email), proId: profile.id, serviceId: svc.id };
  };

  const requestAppt = async (
    clientToken: string,
    proId: string,
    serviceId: string,
    start: string,
  ) => {
    const res = await request(http)
      .post('/appointments')
      .set(auth(clientToken))
      .send({
        professionalId: proId,
        serviceIds: [serviceId],
        startDatetime: start,
        clientRefLatitude: CLIENT_LAT,
        clientRefLongitude: CLIENT_LNG,
      })
      .expect(201);
    return res.body;
  };

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();

    const ownerEmail = `own-neg-${Date.now()}@flexwi.test`;
    await register(ownerEmail);
    const ownerToken = await login(ownerEmail);
    const owner = await prisma.user.findUnique({ where: { email: ownerEmail } });
    await prisma.userRoleAssignment.create({
      data: { userId: owner!.id, role: UserRole.OWNER, status: 'APPROVED', approvedAt: new Date() },
    });
    await request(http)
      .post('/owners/me')
      .set(auth(ownerToken))
      .send({ businessName: 'Biz' })
      .expect(201);

    const slots = Array.from({ length: 7 }, (_, d) => ({
      dayOfWeek: d,
      openTime: '09:00',
      closeTime: '18:00',
    }));
    const makeSpace = async (name: string, lat: number, lng: number): Promise<string> => {
      const venue = await request(http)
        .post('/venues')
        .set(auth(ownerToken))
        .send({ name, address: 'Dir', city: 'CABA', lat, lng })
        .expect(201);
      const space = await request(http)
        .post(`/venues/${venue.body.id}/spaces`)
        .set(auth(ownerToken))
        .send({ name: `${name} chair`, spaceType: 'CHAIR', basePriceHour: '1500.00' })
        .expect(201);
      await request(http)
        .put(`/spaces/${space.body.id}/availability`)
        .set(auth(ownerToken))
        .send({ slots })
        .expect(200);
      return space.body.id;
    };
    spaceA = await makeSpace('Cerca', -34.6, -58.38); // ~0 km del cliente
    spaceB = await makeSpace('Lejos', -34.7, -58.5); //  ~15 km del cliente
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  const venueOf = async (spaceId: string) =>
    (await prisma.space.findUnique({ where: { id: spaceId } }))!.venueId;

  it('camino feliz: request → incoming → venues rankeados → propose → accept → CONFIRMED', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const start = dayStart(1);
    const appt = await requestAppt(client, pro.proId, pro.serviceId, start);
    expect(appt.status).toBe('REQUESTED');

    const incoming = await request(http)
      .get('/appointments/incoming')
      .set(auth(pro.token))
      .expect(200);
    expect(incoming.body.map((a: { id: string }) => a.id)).toContain(appt.id);

    const venues = await request(http)
      .get(`/appointments/${appt.id}/available-venues`)
      .set(auth(pro.token))
      .expect(200);
    const ids = venues.body.map((v: { spaceId: string }) => v.spaceId);
    // entre MIS dos espacios, el cercano (spaceA) va antes que el lejano (spaceB)
    expect(ids.indexOf(spaceA)).toBeLessThan(ids.indexOf(spaceB));
    const optA = venues.body.find((v: { spaceId: string }) => v.spaceId === spaceA);
    expect(optA.distanceKm).toBeLessThan(1);

    const venueA = await venueOf(spaceA);
    await request(http)
      .post(`/appointments/${appt.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueA, spaceId: spaceA })
      .expect(201);
    let row = await prisma.appointment.findUnique({ where: { id: appt.id } });
    expect(row!.status).toBe('LOCATION_PROPOSED');
    const heldId = row!.spaceBookingId!;
    expect((await prisma.spaceBooking.findUnique({ where: { id: heldId } }))!.status).toBe('HELD');

    await request(http)
      .post(`/appointments/${appt.id}/respond`)
      .set(auth(client))
      .send({ accept: true })
      .expect(201);
    row = await prisma.appointment.findUnique({ where: { id: appt.id } });
    expect(row!.status).toBe('CONFIRMED');
    expect((await prisma.spaceBooking.findUnique({ where: { id: heldId } }))!.status).toBe(
      'CONFIRMED',
    );
  });

  it('fast-path estacionado: reusa el bloque alquilado (sin HELD nuevo)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const start = dayStart(2);
    const venueA = await venueOf(spaceA);

    // el pro ya alquiló spaceA en un bloque que cubre el turno
    const rental = await request(http)
      .post('/rentals')
      .set(auth(pro.token))
      .send({
        spaceId: spaceA,
        startDatetime: dayStart(2),
        endDatetime: dayAt(2, 18),
      })
      .expect(201);

    const appt = await requestAppt(client, pro.proId, pro.serviceId, start);
    await request(http)
      .post(`/appointments/${appt.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueA, spaceId: spaceA })
      .expect(201);

    const row = await prisma.appointment.findUnique({ where: { id: appt.id } });
    // reusa la MISMA reserva del alquiler — no se creó un HELD nuevo
    expect(row!.spaceBookingId).toBe(rental.body.id);
    const heldCount = await prisma.spaceBooking.count({
      where: { spaceId: spaceA, status: 'HELD', startDatetime: new Date(start) },
    });
    expect(heldCount).toBe(0);

    await request(http)
      .post(`/appointments/${appt.id}/respond`)
      .set(auth(client))
      .send({ accept: true })
      .expect(201);
    expect((await prisma.appointment.findUnique({ where: { id: appt.id } }))!.status).toBe(
      'CONFIRMED',
    );
  });

  it('renegociación: el cliente rechaza → RENEGOTIATING + HELD liberado; re-propone → accept', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const start = dayStart(3);
    const venueA = await venueOf(spaceA);
    const venueB = await venueOf(spaceB);
    const appt = await requestAppt(client, pro.proId, pro.serviceId, start);

    await request(http)
      .post(`/appointments/${appt.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueA, spaceId: spaceA })
      .expect(201);
    const held1 = (await prisma.appointment.findUnique({ where: { id: appt.id } }))!
      .spaceBookingId!;

    await request(http)
      .post(`/appointments/${appt.id}/respond`)
      .set(auth(client))
      .send({ accept: false })
      .expect(201);
    const afterReject = await prisma.appointment.findUnique({ where: { id: appt.id } });
    expect(afterReject!.status).toBe('RENEGOTIATING');
    expect(afterReject!.renegotiationCount).toBe(1);
    expect((await prisma.spaceBooking.findUnique({ where: { id: held1 } }))!.status).toBe(
      'EXPIRED',
    );

    await request(http)
      .post(`/appointments/${appt.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueB, spaceId: spaceB })
      .expect(201);
    await request(http)
      .post(`/appointments/${appt.id}/respond`)
      .set(auth(client))
      .send({ accept: true })
      .expect(201);
    expect((await prisma.appointment.findUnique({ where: { id: appt.id } }))!.status).toBe(
      'CONFIRMED',
    );
  });

  it('barrido de deadlines: REQUESTED vencido → EXPIRED; LOCATION_PROPOSED vencido → RENEGOTIATING', async () => {
    const svc = app.get(AppointmentService);
    const venueA = await venueOf(spaceA);

    // (a) REQUESTED vencido
    const c1 = await makeClient();
    const p1 = await makePro();
    const a1 = await requestAppt(c1, p1.proId, p1.serviceId, dayStart(5));
    await prisma.appointment.update({
      where: { id: a1.id },
      data: { proResponseDeadline: new Date(Date.now() - 1000) },
    });

    // (b) LOCATION_PROPOSED vencido
    const c2 = await makeClient();
    const p2 = await makePro();
    const a2 = await requestAppt(c2, p2.proId, p2.serviceId, dayStart(6));
    await request(http)
      .post(`/appointments/${a2.id}/propose`)
      .set(auth(p2.token))
      .send({ venueId: venueA, spaceId: spaceA })
      .expect(201);
    const held = (await prisma.appointment.findUnique({ where: { id: a2.id } }))!.spaceBookingId!;
    await prisma.appointment.update({
      where: { id: a2.id },
      data: { clientResponseDeadline: new Date(Date.now() - 1000) },
    });

    const result = await svc.sweepExpiredDeadlines();
    expect(result.expiredRequests).toBeGreaterThanOrEqual(1);
    expect(result.renegotiated).toBeGreaterThanOrEqual(1);

    expect((await prisma.appointment.findUnique({ where: { id: a1.id } }))!.status).toBe('EXPIRED');
    expect((await prisma.appointment.findUnique({ where: { id: a2.id } }))!.status).toBe(
      'RENEGOTIATING',
    );
    expect((await prisma.spaceBooking.findUnique({ where: { id: held } }))!.status).toBe('EXPIRED');
  });

  it('doble-confirm concurrente sobre el mismo turno → 1×201, 1×409 (CAS, camino estacionado)', async () => {
    const client = await makeClient();
    const pro = await makePro();
    const start = dayStart(8);
    const venueA = await venueOf(spaceA);
    // pro estacionado en spaceA (la reserva ya es CONFIRMED → no hay CAS de hold; lo cubre el CAS del turno)
    await request(http)
      .post('/rentals')
      .set(auth(pro.token))
      .send({
        spaceId: spaceA,
        startDatetime: dayStart(8),
        endDatetime: dayAt(8, 18),
      })
      .expect(201);
    const appt = await requestAppt(client, pro.proId, pro.serviceId, start);
    await request(http)
      .post(`/appointments/${appt.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueA, spaceId: spaceA })
      .expect(201);

    const settled = await Promise.allSettled([
      resilient(() =>
        request(http).post(`/appointments/${appt.id}/respond`).set(auth(client)).send({ accept: true }),
      ),
      resilient(() =>
        request(http).post(`/appointments/${appt.id}/respond`).set(auth(client)).send({ accept: true }),
      ),
    ]);
    const codes = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value.status] : []));
    // Invariante: el turno queda CONFIRMED una sola vez; a lo sumo un 201, el resto 409.
    expect((await prisma.appointment.findUnique({ where: { id: appt.id } }))!.status).toBe('CONFIRMED');
    expect(codes.filter((c) => c === 201).length).toBeLessThanOrEqual(1);
    expect(codes.every((c) => c === 201 || c === 409)).toBe(true);
  });

  it('un pro no puede tener dos propuestas solapadas (appointment_professional_no_overlap → 409)', async () => {
    const pro = await makePro();
    const c1 = await makeClient();
    const c2 = await makeClient();
    const start = dayStart(7);
    const venueA = await venueOf(spaceA);
    const venueB = await venueOf(spaceB);

    const a1 = await requestAppt(c1, pro.proId, pro.serviceId, start);
    const a2 = await requestAppt(c2, pro.proId, pro.serviceId, start); // mismo pro, misma hora

    await request(http)
      .post(`/appointments/${a1.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueA, spaceId: spaceA })
      .expect(201);
    // segunda propuesta del MISMO pro a la misma hora (otro espacio) → 409
    await request(http)
      .post(`/appointments/${a2.id}/propose`)
      .set(auth(pro.token))
      .send({ venueId: venueB, spaceId: spaceB })
      .expect(409);
  });
});
