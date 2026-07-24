import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';
import { resilient } from '../utils/resilient';

/**
 * Paso 4 — Parte A: alquiler proactivo (modo estacionado) + el test de concurrencia HTTP
 * obligatorio (CLAUDE.md §8): N profesionales alquilan el MISMO slot a la vez → 1 entra, el
 * resto 409 (la constraint EXCLUDE a través de toda la pila HTTP).
 */
describe('Booking — alquiler proactivo + concurrencia (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  let seq = 0;
  let spaceId: string;

  const START = '2026-07-01T16:00:00.000Z'; // local 13:00 (UTC-3)
  const END = '2026-07-01T17:00:00.000Z'; // local 14:00 — dentro de 09:00–18:00

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const registerLogin = async (email: string): Promise<string> => {
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'X', lastName: 'Y' })
      .expect(201);
    const res = await request(http).post('/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  };

  const makePro = async (): Promise<string> => {
    seq += 1;
    const n = `${seq}-${randomUUID()}`; // capturado: estable aunque seq mute en llamadas concurrentes
    const email = `prc${n}@flexwi.test`;
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Pro', lastName: `C${seq}` })
      .expect(201);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: {
        userId: u!.id,
        role: UserRole.PROFESSIONAL,
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    });
    await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: `prc${n}` },
    });
    const res = await request(http).post('/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();

    // dueño con venue + espacio + disponibilidad (09–18 todos los días)
    const ownerEmail = `own-rent-${Date.now()}@flexwi.test`;
    const ownerToken = await registerLogin(ownerEmail);
    const owner = await prisma.user.findUnique({ where: { email: ownerEmail } });
    await prisma.userRoleAssignment.create({
      data: { userId: owner!.id, role: UserRole.OWNER, status: 'APPROVED', approvedAt: new Date() },
    });
    // re-login para que el token lleve el rol? RolesGuard chequea en DB, así que no hace falta.
    await request(http)
      .post('/owners/me')
      .set(auth(ownerToken))
      .send({ businessName: 'Biz' })
      .expect(201);
    const venue = await request(http)
      .post('/venues')
      .set(auth(ownerToken))
      .send({ name: 'V', address: 'A', city: 'CABA', lat: -34.6, lng: -58.38 })
      .expect(201);
    const space = await request(http)
      .post(`/venues/${venue.body.id}/spaces`)
      .set(auth(ownerToken))
      .send({ name: 'Sillón 1', spaceType: 'CHAIR', basePriceHour: '1500.00' })
      .expect(201);
    spaceId = space.body.id;
    await request(http)
      .put(`/spaces/${spaceId}/availability`)
      .set(auth(ownerToken))
      .send({
        slots: Array.from({ length: 7 }, (_, d) => ({
          dayOfWeek: d,
          openTime: '09:00',
          closeTime: '18:00',
        })),
      })
      .expect(200);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('un profesional alquila un bloque dentro del horario → 201 y aparece en /rentals/mine', async () => {
    const token = await makePro();
    const res = await request(http)
      .post('/rentals')
      .set(auth(token))
      .send({
        spaceId,
        startDatetime: '2026-07-02T16:00:00.000Z',
        endDatetime: '2026-07-02T18:00:00.000Z',
      })
      .expect(201);
    expect(res.body.status).toBe('CONFIRMED');
    expect(res.body.totalAmount).toBe('3000'); // 1500 * 2h

    const mine = await request(http).get('/rentals/mine').set(auth(token)).expect(200);
    expect(mine.body.map((b: { id: string }) => b.id)).toContain(res.body.id);
  });

  it('alquiler fuera del horario del espacio → 400', async () => {
    const token = await makePro();
    await request(http)
      .post('/rentals')
      .set(auth(token))
      .send({
        spaceId,
        startDatetime: '2026-07-03T23:00:00.000Z',
        endDatetime: '2026-07-03T23:30:00.000Z',
      })
      .expect(400);
  });

  it('un segundo alquiler que solapa el mismo espacio → 409', async () => {
    const t1 = await makePro();
    await request(http)
      .post('/rentals')
      .set(auth(t1))
      .send({
        spaceId,
        startDatetime: '2026-07-04T16:00:00.000Z',
        endDatetime: '2026-07-04T17:00:00.000Z',
      })
      .expect(201);
    const t2 = await makePro();
    await request(http)
      .post('/rentals')
      .set(auth(t2))
      .send({
        spaceId,
        startDatetime: '2026-07-04T16:30:00.000Z',
        endDatetime: '2026-07-04T17:30:00.000Z',
      })
      .expect(409);
  });

  it('CONCURRENCIA: N alquileres simultáneos sobre el mismo slot → 1×201, N-1×409', async () => {
    const N = 6;
    const tokens = await Promise.all(Array.from({ length: N }, () => makePro()));
    const settled = await Promise.allSettled(
      tokens.map((t) =>
        resilient(() =>
          request(http).post('/rentals').set(auth(t)).send({ spaceId, startDatetime: START, endDatetime: END }),
        ),
      ),
    );
    // Códigos de las requests que SÍ llegaron a la app (algún reset de transporte del cliente
    // se tolera: la garantía real es la invariante de DB, no el transporte de supertest).
    const codes = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value.status] : []));

    // INVARIANTE AUTORITATIVA (la garantiza la constraint EXCLUDE): exactamente UNA reserva.
    const bookingCount = await prisma.spaceBooking.count({
      where: { spaceId, startDatetime: new Date(START), status: 'CONFIRMED' },
    });
    expect(bookingCount).toBe(1);
    // De las que respondió la app: a lo sumo 1 éxito, el resto 409 (ninguna otra cosa).
    expect(codes.filter((c) => c === 201).length).toBeLessThanOrEqual(1);
    expect(codes.every((c) => c === 201 || c === 409)).toBe(true);
    expect(codes.filter((c) => c === 409).length).toBeGreaterThanOrEqual(codes.length - 1);
  });
});
