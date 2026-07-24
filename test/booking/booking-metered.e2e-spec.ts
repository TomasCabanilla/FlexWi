import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { MeteredService } from '../../src/booking/metered.service';
import { createTestApp } from '../utils/create-test-app';

/**
 * Paso 6 — Alquiler medido + anti-abuso (CLAUDE.md §6).
 * El profesional dispara su check-in/out (el dueño no puede inflar); auto-checkout al fin del
 * bloque (no puede pagar de menos); extensión = bloque adyacente; disputas → revisión admin.
 * Cada test usa su propio espacio para no chocar con la constraint EXCLUDE entre tests.
 */
describe('Booking — alquiler medido (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  let venueId: string;
  let ownerToken: string;
  let ownerId: string;
  let adminToken: string;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
  const hoursFromNow = (h: number) => new Date(Date.now() + h * 3_600_000);

  const register = (email: string) =>
    request(http).post('/auth/register').send({ email, password, firstName: 'N', lastName: 'N' }).expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body.accessToken as string;

  const makePro = async (): Promise<{ token: string; proId: string }> => {
    const tag = randomUUID();
    const email = `mpro-${tag}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: u!.id, role: UserRole.PROFESSIONAL, status: 'APPROVED', approvedAt: new Date() },
    });
    const profile = await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: `mpro-${tag}` },
    });
    return { token: await login(email), proId: profile.id };
  };

  const freshSpace = async (): Promise<string> => {
    const space = await prisma.space.create({
      data: { venueId, name: `Chair-${randomUUID()}`, spaceType: 'CHAIR', basePriceHour: '1500.00' },
    });
    await prisma.spaceAvailability.createMany({
      data: Array.from({ length: 7 }, (_, d) => ({
        spaceId: space.id,
        dayOfWeek: d,
        openTime: '00:00',
        closeTime: '23:59',
        isAvailable: true,
      })),
    });
    return space.id;
  };

  const makeBooking = (
    proId: string,
    spaceId: string,
    start: Date,
    end: Date,
    extra: Record<string, unknown> = {},
  ) =>
    prisma.spaceBooking.create({
      data: {
        spaceId,
        professionalId: proId,
        startDatetime: start,
        endDatetime: end,
        bookedHours: ((end.getTime() - start.getTime()) / 3_600_000).toFixed(2),
        pricePerHour: '1500.00',
        totalAmount: (((end.getTime() - start.getTime()) / 3_600_000) * 1500).toFixed(2),
        status: 'CONFIRMED',
        ...extra,
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();

    const ownerEmail = `mown-${randomUUID()}@flexwi.test`;
    await register(ownerEmail);
    ownerToken = await login(ownerEmail);
    const owner = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const ownerProfile = await prisma.ownerProfile.create({
      data: { userId: owner!.id, businessName: 'Biz' },
    });
    ownerId = ownerProfile.id;
    await prisma.userRoleAssignment.create({
      data: { userId: owner!.id, role: UserRole.OWNER, status: 'APPROVED', approvedAt: new Date() },
    });
    const venue = await prisma.venue.create({
      data: { ownerId, name: 'V', address: 'A', city: 'CABA', lat: '-34.6', lng: '-58.38', status: 'ACTIVE' },
    });
    venueId = venue.id;

    const adminEmail = `madmin-${randomUUID()}@flexwi.test`;
    await register(adminEmail);
    const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
    await prisma.userRoleAssignment.create({
      data: { userId: admin!.id, role: UserRole.ADMIN, status: 'APPROVED', approvedAt: new Date() },
    });
    adminToken = await login(adminEmail);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('check-out cobra el tiempo REAL dentro del bloque (no el bloque completo)', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(2), hoursFromNow(2), {
      status: 'IN_PROGRESS',
      checkInAt: hoursAgo(1),
    });
    const res = await request(http).post(`/rentals/${booking.id}/check-out`).set(auth(pro.token)).expect(201);
    expect(res.body.status).toBe('COMPLETED');
    expect(Number(res.body.actualHours)).toBeCloseTo(1, 1); // ~1h usada (no 4h)
    expect(Number(res.body.totalAmount)).toBeCloseTo(1500, 0);

    const audits = await prisma.auditLog.count({
      where: { entityId: booking.id, action: 'RENTAL_CHECK_OUT' },
    });
    expect(audits).toBe(1);
  });

  it('el dueño NO puede hacer check-out (403); otro profesional tampoco (403)', async () => {
    const pro = await makePro();
    const other = await makePro();
    const spaceId = await freshSpace();
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(2), hoursFromNow(2), {
      status: 'IN_PROGRESS',
      checkInAt: hoursAgo(1),
    });
    await request(http).post(`/rentals/${booking.id}/check-out`).set(auth(ownerToken)).expect(403);
    await request(http).post(`/rentals/${booking.id}/check-out`).set(auth(other.token)).expect(403);
  });

  it('auto-checkout: si el pro no cierra, se cierra al fin del bloque (autoCheckedOut, anti-underpay)', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(3), hoursAgo(2), {
      status: 'IN_PROGRESS',
      checkInAt: hoursAgo(3),
    });
    const swept = await app.get(MeteredService).autoCheckoutSweep();
    expect(swept).toBeGreaterThanOrEqual(1);

    const after = await prisma.spaceBooking.findUnique({ where: { id: booking.id } });
    expect(after!.status).toBe('COMPLETED');
    expect(after!.autoCheckedOut).toBe(true);
    expect(Number(after!.actualHours)).toBeCloseTo(1, 1);
    expect(after!.checkOutAt).not.toBeNull();
  });

  it('extensión: crea un bloque adyacente libre (201) y respeta la EXCLUDE (409 si pisa)', async () => {
    const proA = await makePro();
    const proB = await makePro();
    const spaceId = await freshSpace();
    const day = '2026-08-03';
    await request(http).post('/rentals').set(auth(proB.token))
      .send({ spaceId, startDatetime: `${day}T17:00:00.000Z`, endDatetime: `${day}T18:00:00.000Z` }).expect(201);
    const a = await request(http).post('/rentals').set(auth(proA.token))
      .send({ spaceId, startDatetime: `${day}T15:00:00.000Z`, endDatetime: `${day}T16:00:00.000Z` }).expect(201);

    // extiende a 17:00 → crea [16:00,17:00] (libre) → 201
    const ext = await request(http).post(`/rentals/${a.body.id}/extend`).set(auth(proA.token))
      .send({ newEndDatetime: `${day}T17:00:00.000Z` }).expect(201);
    expect(new Date(ext.body.startDatetime).toISOString()).toBe(`${day}T16:00:00.000Z`);

    // extender hacia 18:00 → bloque [17:00,18:00] ocupado por proB → 409
    await request(http).post(`/rentals/${ext.body.id}/extend`).set(auth(proA.token))
      .send({ newEndDatetime: `${day}T18:00:00.000Z` }).expect(409);
  });

  it('disputa: el dueño la abre, el admin la resuelve; authz (no-dueño 403, no-admin 403)', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(5), hoursAgo(4), {
      status: 'COMPLETED',
      checkInAt: hoursAgo(5),
      checkOutAt: hoursAgo(4),
      actualHours: '1.00',
    });

    const otherOwnerEmail = `mown2-${randomUUID()}@flexwi.test`;
    await register(otherOwnerEmail);
    const oo = await prisma.user.findUnique({ where: { email: otherOwnerEmail } });
    await prisma.ownerProfile.create({ data: { userId: oo!.id, businessName: 'Otra' } });
    await prisma.userRoleAssignment.create({
      data: { userId: oo!.id, role: UserRole.OWNER, status: 'APPROVED', approvedAt: new Date() },
    });
    const otherOwnerToken = await login(otherOwnerEmail);
    await request(http).post(`/rentals/${booking.id}/dispute`).set(auth(otherOwnerToken))
      .send({ reason: 'no es mi local' }).expect(403);

    const opened = await request(http).post(`/rentals/${booking.id}/dispute`).set(auth(ownerToken))
      .send({ reason: 'el tiempo no coincide' }).expect(201);
    expect(opened.body.disputeStatus).toBe('OPEN');

    await request(http).post(`/rentals/${booking.id}/resolve-dispute`).set(auth(pro.token))
      .send({ resolution: 'RESOLVED_OWNER' }).expect(403);

    const resolved = await request(http).post(`/rentals/${booking.id}/resolve-dispute`).set(auth(adminToken))
      .send({ resolution: 'RESOLVED_SPLIT', actualHours: '0.50' }).expect(201);
    expect(resolved.body.disputeStatus).toBe('RESOLVED_SPLIT');
    expect(Number(resolved.body.actualHours)).toBeCloseTo(0.5, 2);
    expect(Number(resolved.body.totalAmount)).toBeCloseTo(750, 0);
  });

  it('disputa con actualHours negativo → 400 (no permite cargo invertido)', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(5), hoursAgo(4));
    await request(http).post(`/rentals/${booking.id}/dispute`).set(auth(ownerToken))
      .send({ reason: 'x' }).expect(201);
    await request(http).post(`/rentals/${booking.id}/resolve-dispute`).set(auth(adminToken))
      .send({ resolution: 'RESOLVED_OWNER', actualHours: '-5' }).expect(400);
  });

  it('extensión de más de 12h → 400 (el bloque es el contrato)', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const day = '2026-08-04';
    const a = await request(http).post('/rentals').set(auth(pro.token))
      .send({ spaceId, startDatetime: `${day}T08:00:00.000Z`, endDatetime: `${day}T09:00:00.000Z` }).expect(201);
    await request(http).post(`/rentals/${a.body.id}/extend`).set(auth(pro.token))
      .send({ newEndDatetime: `${day}T23:00:00.000Z` }).expect(400); // 14h de extensión
  });

  it('sweep de abandonados: CONFIRMED sin check-in y bloque pasado → libera el slot + turno NO_SHOW', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(3), hoursAgo(2)); // CONFIRMED, sin check-in
    const clientEmail = `cli-${randomUUID()}@flexwi.test`;
    const cu = await prisma.user.create({
      data: { email: clientEmail, firstName: 'C', lastName: 'L', clientProfile: { create: {} } },
      include: { clientProfile: true },
    });
    const appt = await prisma.appointment.create({
      data: {
        clientId: cu.clientProfile!.id,
        professionalId: pro.proId,
        spaceBookingId: booking.id,
        startDatetime: hoursAgo(3),
        endDatetime: hoursAgo(2),
        totalDurationMin: 60,
        totalAmount: '2000.00',
        status: 'CONFIRMED',
        qrCode: randomUUID(),
        confirmationCode: randomUUID(),
      },
    });

    const released = await app.get(MeteredService).sweepAbandonedConfirmed();
    expect(released).toBeGreaterThanOrEqual(1);
    expect((await prisma.spaceBooking.findUnique({ where: { id: booking.id } }))!.status).toBe('EXPIRED');
    expect((await prisma.appointment.findUnique({ where: { id: appt.id } }))!.status).toBe('NO_SHOW');
    // El no-show incrementa noShowCount del cliente (alimenta el bloqueo anti-farming, Paso 7).
    expect(
      (await prisma.clientProfile.findUnique({ where: { id: cu.clientProfile!.id } }))!.noShowCount,
    ).toBe(1);
  });

  it('cancelar un alquiler cancela también los turnos vinculados', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    const day = '2026-08-05';
    const rental = await request(http).post('/rentals').set(auth(pro.token))
      .send({ spaceId, startDatetime: `${day}T10:00:00.000Z`, endDatetime: `${day}T12:00:00.000Z` }).expect(201);
    const cu = await prisma.user.create({
      data: { email: `cli-${randomUUID()}@flexwi.test`, firstName: 'C', lastName: 'L', clientProfile: { create: {} } },
      include: { clientProfile: true },
    });
    const appt = await prisma.appointment.create({
      data: {
        clientId: cu.clientProfile!.id,
        professionalId: pro.proId,
        spaceBookingId: rental.body.id,
        startDatetime: `${day}T10:00:00.000Z`,
        endDatetime: `${day}T11:00:00.000Z`,
        totalDurationMin: 60,
        totalAmount: '2000.00',
        status: 'CONFIRMED',
        qrCode: randomUUID(),
        confirmationCode: randomUUID(),
      },
    });

    await request(http).post(`/rentals/${rental.body.id}/cancel`).set(auth(pro.token)).expect(201);
    expect((await prisma.spaceBooking.findUnique({ where: { id: rental.body.id } }))!.status).toBe('CANCELLED');
    const after = await prisma.appointment.findUnique({ where: { id: appt.id } });
    expect(after!.status).toBe('CANCELLED');
    expect(after!.spaceBookingId).toBeNull();
  });

  it('no-show del cliente (caso A): 1ª falta perdonada, 2ª cobra la fórmula; guards de gracia/check-in', async () => {
    const pro = await makePro();
    const spaceId = await freshSpace();
    // bloque en curso (check-in hecho) con inicio pasado → gracia superada.
    const booking = await makeBooking(pro.proId, spaceId, hoursAgo(2), hoursAgo(1), {
      status: 'IN_PROGRESS',
      checkInAt: hoursAgo(2),
    });
    const cu = await prisma.user.create({
      data: { email: `nos-${randomUUID()}@flexwi.test`, firstName: 'C', lastName: 'L', clientProfile: { create: {} } },
      include: { clientProfile: true },
    });
    const mkAppt = () =>
      prisma.appointment.create({
        data: {
          clientId: cu.clientProfile!.id,
          professionalId: pro.proId,
          spaceBookingId: booking.id,
          startDatetime: hoursAgo(2),
          endDatetime: hoursAgo(1),
          totalDurationMin: 60,
          totalAmount: '2000.00',
          status: 'IN_PROGRESS',
          qrCode: randomUUID(),
          confirmationCode: randomUUID(),
        },
      });

    const appt1 = await mkAppt();
    // otro pro no puede marcar el no-show de este turno
    const otherPro = await makePro();
    await request(http).post(`/appointments/${appt1.id}/no-show`).set(auth(otherPro.token)).expect(403);
    // 1ª falta → perdonada
    const first = await request(http).post(`/appointments/${appt1.id}/no-show`).set(auth(pro.token)).expect(201);
    expect(first.body.status).toBe('NO_SHOW');
    expect(first.body.forgiven).toBe(true);
    expect(first.body.penaltyCharged).toBe(false);
    expect((await prisma.clientProfile.findUnique({ where: { id: cu.clientProfile!.id } }))!.noShowCount).toBe(1);

    // 2ª falta (mismo cliente) → se cobra: penalidad = clamp(50%×2000, 2×1500, 4×1500) = 3000
    const appt2 = await mkAppt();
    const second = await request(http).post(`/appointments/${appt2.id}/no-show`).set(auth(pro.token)).expect(201);
    expect(second.body.forgiven).toBeUndefined();
    expect(second.body.penaltyAmount).toBe('3000.00');

    // guard: sin check-in del bloque no se puede marcar
    const noCk = await makeBooking(pro.proId, await freshSpace(), hoursAgo(2), hoursAgo(1)); // CONFIRMED, sin checkInAt
    const apptNoCk = await prisma.appointment.create({
      data: { clientId: cu.clientProfile!.id, professionalId: pro.proId, spaceBookingId: noCk.id, startDatetime: hoursAgo(2), endDatetime: hoursAgo(1), totalDurationMin: 60, totalAmount: '2000.00', status: 'CONFIRMED', qrCode: randomUUID(), confirmationCode: randomUUID() },
    });
    await request(http).post(`/appointments/${apptNoCk.id}/no-show`).set(auth(pro.token)).expect(400);

    // guard: antes de la gracia (turno futuro) no se puede
    const fut = await makeBooking(pro.proId, await freshSpace(), new Date(Date.now() + 3_600_000), new Date(Date.now() + 7_200_000), { status: 'IN_PROGRESS', checkInAt: new Date() });
    const apptFut = await prisma.appointment.create({
      data: { clientId: cu.clientProfile!.id, professionalId: pro.proId, spaceBookingId: fut.id, startDatetime: new Date(Date.now() + 3_600_000), endDatetime: new Date(Date.now() + 7_200_000), totalDurationMin: 60, totalAmount: '2000.00', status: 'CONFIRMED', qrCode: randomUUID(), confirmationCode: randomUUID() },
    });
    await request(http).post(`/appointments/${apptFut.id}/no-show`).set(auth(pro.token)).expect(400);
  });
});
