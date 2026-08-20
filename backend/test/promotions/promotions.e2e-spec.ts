import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PromotionsService } from '../../src/promotions/promotions.service';
import { createTestApp } from '../utils/create-test-app';

/**
 * Promociones: promo de SERVICIO del profesional (pro-funded) + promo de ALQUILER del dueño
 * (owner-funded). CRUD con autorización a nivel objeto + la resolución de descuento contra DB real.
 */
describe('Promotions (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  let promotions: PromotionsService;
  const password = 'Contrasena123';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const future = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const pastISO = new Date(Date.now() - 86_400_000).toISOString();

  const register = (email: string) =>
    request(http).post('/auth/register').send({ email, password, firstName: 'P', lastName: 'Q' }).expect(201);
  const login = async (email: string) =>
    (await request(http).post('/auth/login').send({ email, password }).expect(200)).body.accessToken as string;

  const makeClient = async () => {
    const email = `promo-cli-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    const c = await prisma.clientProfile.findUnique({ where: { userId: u!.id } });
    return { userId: u!.id, clientId: c!.id, token: await login(email) };
  };

  const makePro = async () => {
    const email = `promo-pro-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: u!.id, role: UserRole.PROFESSIONAL, status: 'APPROVED', approvedAt: new Date() },
    });
    const profile = await prisma.professionalProfile.create({
      data: { userId: u!.id, publicSlug: `promo-pro-${randomUUID()}`, isVerified: true, averageRating: '4.9' },
    });
    const service = await prisma.professionalService.create({
      data: { professionalId: profile.id, name: 'Corte', durationMin: 60, price: '5000.00' },
    });
    return { userId: u!.id, proId: profile.id, serviceId: service.id, token: await login(email) };
  };

  const makeOwner = async () => {
    const email = `promo-own-${randomUUID()}@flexwi.test`;
    await register(email);
    const u = await prisma.user.findUnique({ where: { email } });
    await prisma.userRoleAssignment.create({
      data: { userId: u!.id, role: UserRole.OWNER, status: 'APPROVED', approvedAt: new Date() },
    });
    const owner = await prisma.ownerProfile.create({ data: { userId: u!.id, businessName: 'Biz' } });
    const venue = await prisma.venue.create({
      data: { ownerId: owner.id, name: 'V', address: 'A', city: 'CABA', lat: '-34.6', lng: '-58.38', status: 'ACTIVE' },
    });
    const space = await prisma.space.create({
      data: { venueId: venue.id, name: `S-${randomUUID()}`, spaceType: 'CHAIR', basePriceHour: '1000.00' },
    });
    return { ownerId: owner.id, venueId: venue.id, spaceId: space.id, token: await login(email) };
  };

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
    promotions = app.get(PromotionsService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  // ------------------------------------------------ promo de servicio del pro

  it('el pro crea/lista/edita/borra su promo; otro pro no puede editarla (404)', async () => {
    const pro = await makePro();
    const code = `OFF-${randomUUID().slice(0, 8)}`;
    const created = await request(http)
      .post('/promotions')
      .set(auth(pro.token))
      .send({
        title: '20% off', promoCode: code, discountType: 'PERCENTAGE', discountValue: '20.00',
        startsAt: pastISO, endsAt: future, serviceIds: [pro.serviceId],
      })
      .expect(201);
    expect(created.body.promoCode).toBe(code);

    const mine = await request(http).get('/promotions/mine').set(auth(pro.token)).expect(200);
    expect(mine.body.some((p: { id: string }) => p.id === created.body.id)).toBe(true);

    await request(http)
      .patch(`/promotions/${created.body.id}`)
      .set(auth(pro.token))
      .send({ title: 'nuevo' })
      .expect(200);

    // Otro pro no puede tocarla.
    const other = await makePro();
    await request(http)
      .patch(`/promotions/${created.body.id}`)
      .set(auth(other.token))
      .send({ title: 'hack' })
      .expect(404);

    await request(http).delete(`/promotions/${created.body.id}`).set(auth(pro.token)).expect(200);
  });

  it('código duplicado → 400; porcentaje > 100 → 400', async () => {
    const pro = await makePro();
    const code = `DUP-${randomUUID().slice(0, 8)}`;
    const body = { title: 'x', promoCode: code, discountType: 'PERCENTAGE', discountValue: '10.00', startsAt: pastISO, endsAt: future };
    await request(http).post('/promotions').set(auth(pro.token)).send(body).expect(201);
    await request(http).post('/promotions').set(auth(pro.token)).send(body).expect(400); // dup code

    await request(http)
      .post('/promotions')
      .set(auth(pro.token))
      .send({ ...body, promoCode: `P-${randomUUID().slice(0, 8)}`, discountValue: '150.00' })
      .expect(400); // > 100%
  });

  it('preview + resolución del descuento contra DB (PERCENTAGE sobre el servicio cubierto)', async () => {
    const pro = await makePro();
    const client = await makeClient();
    const code = `PV-${randomUUID().slice(0, 8)}`;
    await request(http)
      .post('/promotions')
      .set(auth(pro.token))
      .send({ title: 'x', promoCode: code, discountType: 'PERCENTAGE', discountValue: '20.00', startsAt: pastISO, endsAt: future, serviceIds: [pro.serviceId] })
      .expect(201);

    // Turno del cliente con ese servicio (priceSnapshot 5000).
    const appt = await prisma.appointment.create({
      data: {
        clientId: client.clientId, professionalId: pro.proId,
        startDatetime: new Date(Date.now() + 86_400_000), endDatetime: new Date(Date.now() + 90_000_000),
        totalDurationMin: 60, totalAmount: '5000.00', status: 'REQUESTED',
        qrCode: randomUUID(), confirmationCode: randomUUID(),
        services: { create: { serviceId: pro.serviceId, nameSnapshot: 'Corte', durationMinSnapshot: 60, priceSnapshot: '5000.00' } },
      },
    });

    const preview = await request(http)
      .get(`/promotions/preview?code=${code}&appointmentId=${appt.id}`)
      .set(auth(client.token))
      .expect(200);
    expect(preview.body.valid).toBe(true);
    expect(preview.body.discount).toBe('1000.00'); // 20% de 5000

    // IDOR: OTRO cliente NO puede previsualizar la promo de un turno ajeno.
    const intruder = await makeClient();
    await request(http)
      .get(`/promotions/preview?code=${code}&appointmentId=${appt.id}`)
      .set(auth(intruder.token))
      .expect(404);

    const resolved = await promotions.resolveProPromo(code, appt.id);
    expect(resolved!.discount.toFixed(2)).toBe('1000.00');

    // Reserva atómica idempotente por turno.
    const r1 = await promotions.reserveProPromo(resolved!.promotionId, appt.id, resolved!.discount);
    const r2 = await promotions.reserveProPromo(resolved!.promotionId, appt.id, resolved!.discount);
    expect(r1!.toFixed(2)).toBe('1000.00');
    expect(r2!.toFixed(2)).toBe('1000.00'); // idempotente (mismo descuento)
    const uses = await prisma.appointmentPromotion.count({ where: { appointmentId: appt.id } });
    expect(uses).toBe(1); // @unique(appointmentId) → no duplica
  });

  it('maxRedemptions autoritativo: la 2a reserva (otro turno) sobre una promo de tope 1 → null', async () => {
    const pro = await makePro();
    const client = await makeClient();
    const code = `MAX1-${randomUUID().slice(0, 8)}`;
    const promo = await request(http)
      .post('/promotions')
      .set(auth(pro.token))
      .send({ title: 'x', promoCode: code, discountType: 'FIXED', discountValue: '500.00', startsAt: pastISO, endsAt: future, maxRedemptions: 1 })
      .expect(201);

    const mkAppt = () =>
      prisma.appointment.create({
        data: {
          clientId: client.clientId, professionalId: pro.proId,
          startDatetime: new Date(Date.now() + 86_400_000), endDatetime: new Date(Date.now() + 90_000_000),
          totalDurationMin: 60, totalAmount: '5000.00', status: 'REQUESTED',
          qrCode: randomUUID(), confirmationCode: randomUUID(),
          services: { create: { serviceId: pro.serviceId, nameSnapshot: 'C', durationMinSnapshot: 60, priceSnapshot: '5000.00' } },
        },
      });
    const a1 = await mkAppt();
    const a2 = await mkAppt();
    expect(await promotions.reserveProPromo(promo.body.id, a1.id, new Decimal('500'))).not.toBeNull();
    expect(await promotions.reserveProPromo(promo.body.id, a2.id, new Decimal('500'))).toBeNull(); // tope 1 agotado

    // Borrar una promo con canjes → 400 (no destruye el historial).
    await request(http).delete(`/promotions/${promo.body.id}`).set(auth(pro.token)).expect(400);
  });

  it('un cliente no puede crear promos (403)', async () => {
    const client = await makeClient();
    await request(http)
      .post('/promotions')
      .set(auth(client.token))
      .send({ title: 'x', promoCode: `C-${randomUUID().slice(0, 8)}`, discountType: 'FIXED', discountValue: '100.00', startsAt: pastISO, endsAt: future })
      .expect(403);
  });

  // ------------------------------------------------ promo de alquiler del dueño

  it('el dueño crea/lista su promo de alquiler; un pro no puede (403)', async () => {
    const owner = await makeOwner();
    const created = await request(http)
      .post('/promotions/rental')
      .set(auth(owner.token))
      .send({ title: '1a hora gratis', promoType: 'FIRST_HOUR_FREE', value: '1', venueId: owner.venueId, startsAt: pastISO, endsAt: future })
      .expect(201);
    expect(created.body.promoType).toBe('FIRST_HOUR_FREE');

    const mine = await request(http).get('/promotions/rental/mine').set(auth(owner.token)).expect(200);
    expect(mine.body.length).toBeGreaterThanOrEqual(1);

    const pro = await makePro();
    await request(http)
      .post('/promotions/rental')
      .set(auth(pro.token))
      .send({ title: 'x', promoType: 'PCT_OFF', value: '10', startsAt: pastISO, endsAt: future })
      .expect(403);
  });

  it('resolución de la promo de alquiler contra DB (FIRST_HOUR_FREE) + registro idempotente', async () => {
    const owner = await makeOwner();
    const pro = await makePro();
    await request(http)
      .post('/promotions/rental')
      .set(auth(owner.token))
      .send({ title: '1a hora gratis', promoType: 'FIRST_HOUR_FREE', value: '1', venueId: owner.venueId, startsAt: pastISO, endsAt: future })
      .expect(201);

    const start = new Date(Date.now() - 3_600_000);
    const booking = await prisma.spaceBooking.create({
      data: {
        spaceId: owner.spaceId, professionalId: pro.proId,
        startDatetime: start, endDatetime: new Date(start.getTime() + 2 * 3_600_000),
        bookedHours: '2.00', actualHours: '2.00', pricePerHour: '1000.00', totalAmount: '2000.00', status: 'COMPLETED',
      },
    });

    const r = await promotions.resolveRentalPromo(booking.id);
    expect(r!.discount.toFixed(2)).toBe('1000.00'); // 1 hora × 1000

    // IDOR: otro pro NO puede previsualizar la promo del bloque ajeno.
    const otherPro = await makePro();
    await request(http)
      .get(`/promotions/rental/preview?spaceBookingId=${booking.id}`)
      .set(auth(otherPro.token))
      .expect(404);

    // Reserva atómica idempotente por bloque.
    const a1 = await promotions.reserveRentalRedemption(r!.promoId, booking.id, pro.proId, r!.discount);
    const a2 = await promotions.reserveRentalRedemption(r!.promoId, booking.id, pro.proId, r!.discount);
    expect(a1!.toFixed(2)).toBe('1000.00');
    expect(a2!.toFixed(2)).toBe('1000.00'); // idempotente
    const uses = await prisma.rentalPromoRedemption.count({ where: { spaceBookingId: booking.id } });
    expect(uses).toBe(1); // @unique(spaceBookingId)

    // oncePerPro (default true, autoritativo): un segundo bloque del MISMO pro → reserve null.
    const b2 = await prisma.spaceBooking.create({
      data: {
        spaceId: owner.spaceId, professionalId: pro.proId,
        startDatetime: start, endDatetime: new Date(start.getTime() + 3_600_000),
        bookedHours: '1.00', actualHours: '1.00', pricePerHour: '1000.00', totalAmount: '1000.00', status: 'COMPLETED',
      },
    });
    expect(await promotions.resolveRentalPromo(b2.id)).toBeNull(); // resolve ya lo filtra
    // Y aunque se forzara la reserva, es null (oncePerPro agotado bajo lock).
    expect(await promotions.reserveRentalRedemption(r!.promoId, b2.id, pro.proId, r!.discount)).toBeNull();
  });
});
