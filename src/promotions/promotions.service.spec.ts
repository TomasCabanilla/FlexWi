import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PromotionsService } from './promotions.service';

function build() {
  const db: any = {
    promotion: { findUnique: jest.fn() },
    appointment: { findUnique: jest.fn() },
    appointmentPromotion: { count: jest.fn().mockResolvedValue(0), create: jest.fn() },
    spaceBooking: { findUnique: jest.fn(), count: jest.fn().mockResolvedValue(0) },
    spaceRentalPromo: { findMany: jest.fn().mockResolvedValue([]) },
    rentalPromoRedemption: { count: jest.fn().mockResolvedValue(0), create: jest.fn() },
  };
  const service = new PromotionsService(db as PrismaService);
  return { service, db };
}

const D = (s: string) => new Prisma.Decimal(s);
const future = new Date(Date.now() + 86_400_000);
const past = new Date(Date.now() - 86_400_000);

describe('PromotionsService.resolveProPromo (pro-funded)', () => {
  const apptWith = (services: { serviceId: string; price: string }[], proId = 'pro-1') => ({
    professionalId: proId,
    services: services.map((s) => ({ serviceId: s.serviceId, priceSnapshot: D(s.price) })),
  });

  it('PERCENTAGE 20% sobre la base cubierta', async () => {
    const { service, db } = build();
    db.promotion.findUnique.mockResolvedValue({
      id: 'promo-1', title: 'X', professionalId: 'pro-1',
      discountType: 'PERCENTAGE', discountValue: D('20.00'),
      startsAt: past, endsAt: future, maxRedemptions: null, services: [],
    });
    db.appointment.findUnique.mockResolvedValue(apptWith([{ serviceId: 's1', price: '5000.00' }]));
    const r = await service.resolveProPromo('CODE', 'appt-1');
    expect(r!.discount.toFixed(2)).toBe('1000.00'); // 20% de 5000
  });

  it('FIXED acotado a la base cubierta', async () => {
    const { service, db } = build();
    db.promotion.findUnique.mockResolvedValue({
      id: 'p', title: 'X', professionalId: 'pro-1',
      discountType: 'FIXED', discountValue: D('9000.00'),
      startsAt: past, endsAt: future, maxRedemptions: null, services: [],
    });
    db.appointment.findUnique.mockResolvedValue(apptWith([{ serviceId: 's1', price: '5000.00' }]));
    const r = await service.resolveProPromo('CODE', 'appt-1');
    expect(r!.discount.toFixed(2)).toBe('5000.00'); // min(9000, 5000)
  });

  it('restringida a servicios: la base es solo el servicio cubierto', async () => {
    const { service, db } = build();
    db.promotion.findUnique.mockResolvedValue({
      id: 'p', title: 'X', professionalId: 'pro-1',
      discountType: 'PERCENTAGE', discountValue: D('50.00'),
      startsAt: past, endsAt: future, maxRedemptions: null,
      services: [{ serviceId: 's2' }],
    });
    db.appointment.findUnique.mockResolvedValue(
      apptWith([{ serviceId: 's1', price: '4000.00' }, { serviceId: 's2', price: '2000.00' }]),
    );
    const r = await service.resolveProPromo('CODE', 'appt-1');
    expect(r!.discount.toFixed(2)).toBe('1000.00'); // 50% de 2000 (solo s2)
  });

  it('código inexistente / vencido / de otro pro → null', async () => {
    const { service, db } = build();
    db.promotion.findUnique.mockResolvedValueOnce(null);
    expect(await service.resolveProPromo('X', 'a')).toBeNull();

    db.promotion.findUnique.mockResolvedValue({
      id: 'p', title: 'X', professionalId: 'pro-1', discountType: 'FIXED', discountValue: D('100'),
      startsAt: past, endsAt: past, maxRedemptions: null, services: [], // vencida
    });
    expect(await service.resolveProPromo('X', 'a')).toBeNull();

    db.promotion.findUnique.mockResolvedValue({
      id: 'p', title: 'X', professionalId: 'pro-1', discountType: 'FIXED', discountValue: D('100'),
      startsAt: past, endsAt: future, maxRedemptions: null, services: [],
    });
    db.appointment.findUnique.mockResolvedValue(apptWith([{ serviceId: 's1', price: '5000' }], 'pro-OTRO'));
    expect(await service.resolveProPromo('X', 'a')).toBeNull();
  });

  it('tope de canjes alcanzado → null', async () => {
    const { service, db } = build();
    db.promotion.findUnique.mockResolvedValue({
      id: 'p', title: 'X', professionalId: 'pro-1', discountType: 'FIXED', discountValue: D('100'),
      startsAt: past, endsAt: future, maxRedemptions: 5, services: [],
    });
    db.appointment.findUnique.mockResolvedValue(apptWith([{ serviceId: 's1', price: '5000' }]));
    db.appointmentPromotion.count.mockResolvedValue(5);
    expect(await service.resolveProPromo('X', 'a')).toBeNull();
  });
});

describe('PromotionsService.resolveRentalPromo (owner-funded)', () => {
  const bookingWith = (over: Record<string, unknown> = {}) => ({
    id: 'b1', professionalId: 'pro-1', actualHours: D('2.00'), bookedHours: D('2.00'),
    pricePerHour: D('1000.00'), spaceId: 'sp-1',
    space: { venueId: 'v-1', venue: { ownerId: 'own-1' } },
    professional: { isVerified: true, averageRating: D('4.9') },
    ...over,
  });
  const promo = (over: Record<string, unknown> = {}) => ({
    id: 'rp-1', promoType: 'PCT_OFF', value: D('20.00'), eligibility: 'ALL_PROS',
    minRating: null, oncePerPro: false, maxRedemptions: null, ...over,
  });

  it('PCT_OFF 20% sobre el alquiler real (2h × 1000 = 2000 → 400)', async () => {
    const { service, db } = build();
    db.spaceBooking.findUnique.mockResolvedValue(bookingWith());
    db.spaceRentalPromo.findMany.mockResolvedValue([promo()]);
    const r = await service.resolveRentalPromo('b1');
    expect(r!.discount.toFixed(2)).toBe('400.00');
  });

  it('FIRST_HOUR_FREE = 1 × pricePerHour', async () => {
    const { service, db } = build();
    db.spaceBooking.findUnique.mockResolvedValue(bookingWith());
    db.spaceRentalPromo.findMany.mockResolvedValue([promo({ promoType: 'FIRST_HOUR_FREE', value: D('0') })]);
    const r = await service.resolveRentalPromo('b1');
    expect(r!.discount.toFixed(2)).toBe('1000.00');
  });

  it('FIRST_N_HOURS_FREE acotado a las horas reales', async () => {
    const { service, db } = build();
    db.spaceBooking.findUnique.mockResolvedValue(bookingWith({ actualHours: D('1.50') }));
    db.spaceRentalPromo.findMany.mockResolvedValue([promo({ promoType: 'FIRST_N_HOURS_FREE', value: D('3') })]);
    const r = await service.resolveRentalPromo('b1');
    expect(r!.discount.toFixed(2)).toBe('1500.00'); // min(3, 1.5)=1.5 × 1000
  });

  it('elegibilidad VERIFIED_ONLY: pro no verificado → se salta', async () => {
    const { service, db } = build();
    db.spaceBooking.findUnique.mockResolvedValue(
      bookingWith({ professional: { isVerified: false, averageRating: D('4.9') } }),
    );
    db.spaceRentalPromo.findMany.mockResolvedValue([promo({ eligibility: 'VERIFIED_ONLY' })]);
    expect(await service.resolveRentalPromo('b1')).toBeNull();
  });

  it('oncePerPro: ya canjeada por el pro → se salta', async () => {
    const { service, db } = build();
    db.spaceBooking.findUnique.mockResolvedValue(bookingWith());
    db.spaceRentalPromo.findMany.mockResolvedValue([promo({ oncePerPro: true })]);
    db.rentalPromoRedemption.count.mockResolvedValue(1);
    expect(await service.resolveRentalPromo('b1')).toBeNull();
  });

  it('elige la MEJOR promo aplicable (mayor descuento)', async () => {
    const { service, db } = build();
    db.spaceBooking.findUnique.mockResolvedValue(bookingWith());
    db.spaceRentalPromo.findMany.mockResolvedValue([
      promo({ id: 'a', promoType: 'PCT_OFF', value: D('10.00') }), // 200
      promo({ id: 'b', promoType: 'FIXED_OFF', value: D('700.00') }), // 700
    ]);
    const r = await service.resolveRentalPromo('b1');
    expect(r!.promoId).toBe('b');
    expect(r!.discount.toFixed(2)).toBe('700.00');
  });
});
