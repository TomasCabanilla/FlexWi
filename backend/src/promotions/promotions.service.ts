import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SpaceBookingStatus } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { round2 } from '../common/money/money.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePromotionDto,
  CreateRentalPromoDto,
  UpdatePromotionDto,
  UpdateRentalPromoDto,
} from './dto/promotions.dto';

const ACTIVE_BOOKING: SpaceBookingStatus[] = [
  SpaceBookingStatus.CONFIRMED,
  SpaceBookingStatus.IN_PROGRESS,
  SpaceBookingStatus.COMPLETED,
];

/**
 * Promociones (descuentos NO financiados por la plataforma):
 *  - Promo de SERVICIO del profesional (pro-funded): baja el precio del cliente; la comisión se
 *    calcula sobre el precio CON descuento (el pro absorbe el resto). 0 costo directo de plataforma.
 *  - Promo de ALQUILER del dueño (owner-funded): baja lo que paga el pro por el bloque; el dueño lo
 *    absorbe. Comisión de plataforma sobre alquiler = 0 en MVP → 0 costo de plataforma.
 * La resolución/aplicación de las promos la consumen payments (authorize del servicio / capture del
 * alquiler). Ver [[flexwi-open-decisions]].
 */
@Injectable()
export class PromotionsService {
  private readonly logger = new Logger(PromotionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ========================================= promo de servicio del profesional

  private async requirePro(userId: string) {
    const pro = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }

  async createPromotion(userId: string, dto: CreatePromotionDto) {
    const pro = await this.requirePro(userId);
    if (new Date(dto.endsAt).getTime() <= new Date(dto.startsAt).getTime()) {
      throw new BadRequestException('endsAt debe ser posterior a startsAt');
    }
    const value = round2(dto.discountValue);
    if (dto.discountType === 'PERCENTAGE' && value.greaterThan(100)) {
      throw new BadRequestException('El porcentaje no puede superar 100');
    }
    if (value.lessThanOrEqualTo(0)) {
      throw new BadRequestException('discountValue debe ser > 0');
    }
    // Los servicios deben ser del propio pro.
    if (dto.serviceIds?.length) {
      const owned = await this.prisma.professionalService.count({
        where: { id: { in: dto.serviceIds }, professionalId: pro.id },
      });
      if (owned !== dto.serviceIds.length) {
        throw new BadRequestException('Algún servicio no existe o no es tuyo');
      }
    }
    try {
      return await this.prisma.promotion.create({
        data: {
          professionalId: pro.id,
          title: dto.title,
          promoCode: dto.promoCode,
          discountType: dto.discountType,
          discountValue: value.toFixed(2),
          startsAt: new Date(dto.startsAt),
          endsAt: new Date(dto.endsAt),
          maxRedemptions: dto.maxRedemptions ?? null,
          services: dto.serviceIds?.length
            ? { create: dto.serviceIds.map((serviceId) => ({ serviceId })) }
            : undefined,
        },
        include: { services: { select: { serviceId: true } } },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException('Ese código de promo ya existe');
      }
      throw e;
    }
  }

  async listMine(userId: string) {
    const pro = await this.requirePro(userId);
    return this.prisma.promotion.findMany({
      where: { professionalId: pro.id },
      orderBy: { createdAt: 'desc' },
      include: {
        services: { select: { serviceId: true } },
        _count: { select: { appointments: true } },
      },
    });
  }

  async updatePromotion(userId: string, id: string, dto: UpdatePromotionDto) {
    const pro = await this.requirePro(userId);
    const promo = await this.prisma.promotion.findUnique({ where: { id }, select: { professionalId: true } });
    if (!promo || promo.professionalId !== pro.id) {
      throw new NotFoundException('Promo no encontrada');
    }
    if (dto.endsAt && new Date(dto.endsAt).getTime() <= Date.now()) {
      throw new BadRequestException('endsAt debe ser futuro');
    }
    return this.prisma.promotion.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.endsAt !== undefined ? { endsAt: new Date(dto.endsAt) } : {}),
        ...(dto.maxRedemptions !== undefined ? { maxRedemptions: dto.maxRedemptions } : {}),
      },
    });
  }

  async removePromotion(userId: string, id: string) {
    const pro = await this.requirePro(userId);
    const promo = await this.prisma.promotion.findUnique({ where: { id }, select: { professionalId: true } });
    if (!promo || promo.professionalId !== pro.id) {
      throw new NotFoundException('Promo no encontrada');
    }
    try {
      await this.prisma.promotion.delete({ where: { id } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
        // Tiene canjes (AppointmentPromotion, Restrict) → no borrar el historial: desactivar.
        throw new BadRequestException('La promo ya tiene canjes; editá su vigencia en vez de borrarla');
      }
      throw e;
    }
    return { deleted: true };
  }

  /** Previsualiza el descuento de un código para el PROPIO turno del cliente (chequea propiedad). */
  async previewProPromo(userId: string, promoCode: string, appointmentId: string) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { client: { select: { userId: true } } },
    });
    if (!appt || appt.client.userId !== userId) {
      throw new NotFoundException('Turno no encontrado');
    }
    return this.resolveProPromo(promoCode, appointmentId);
  }

  /**
   * Reserva ATÓMICAMENTE una promo de servicio para un turno y devuelve el descuento a aplicar (o
   * null si el tope se alcanzó). Serializa canjes concurrentes con `FOR UPDATE` sobre la Promotion →
   * maxRedemptions es autoritativo (no check-then-write). Idempotente por @unique(appointmentId).
   * DEBE llamarse ANTES de aplicar el descuento; el descuento se aplica solo si devuelve no-null.
   */
  async reserveProPromo(
    promotionId: string,
    appointmentId: string,
    discount: Decimal,
  ): Promise<Decimal | null> {
    return this.prisma.$transaction(async (db) => {
      const existing = await db.appointmentPromotion.findUnique({
        where: { appointmentId },
        select: { discountApplied: true },
      });
      if (existing) {
        return round2(existing.discountApplied.toString()); // idempotente (retry/re-confirm)
      }
      await db.$queryRaw(Prisma.sql`SELECT id FROM "Promotion" WHERE id = ${promotionId} FOR UPDATE`);
      const promo = await db.promotion.findUnique({
        where: { id: promotionId },
        select: { maxRedemptions: true },
      });
      if (!promo) {
        return null;
      }
      if (promo.maxRedemptions != null) {
        const used = await db.appointmentPromotion.count({ where: { promotionId } });
        if (used >= promo.maxRedemptions) {
          return null; // tope alcanzado (autoritativo bajo lock)
        }
      }
      try {
        await db.appointmentPromotion.create({
          data: { promotionId, appointmentId, discountApplied: discount.toFixed(2) },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          return round2(discount); // carrera en el mismo turno → ya registrado
        }
        throw e;
      }
      return round2(discount);
    });
  }

  /** Revierte una reserva de promo de servicio (turno anulado/rechazado antes de completarse). */
  async releaseProPromo(appointmentId: string): Promise<void> {
    await this.prisma.appointmentPromotion
      .deleteMany({ where: { appointmentId } })
      .catch((e) => this.logger.error(`Release de promo de servicio ${appointmentId} falló: ${e}`));
  }

  /**
   * Resuelve el descuento de una promo de servicio para un turno (read-only). Devuelve null si el
   * código no aplica (inexistente/vencido/de otro pro/sin servicios cubiertos/tope alcanzado) → el
   * cliente paga precio normal (no se lanza para no romper el confirm por un código mal tipeado).
   */
  async resolveProPromo(
    promoCode: string,
    appointmentId: string,
  ): Promise<{ promotionId: string; discount: Decimal; title: string } | null> {
    const promo = await this.prisma.promotion.findUnique({
      where: { promoCode },
      select: {
        id: true,
        title: true,
        professionalId: true,
        discountType: true,
        discountValue: true,
        startsAt: true,
        endsAt: true,
        maxRedemptions: true,
        services: { select: { serviceId: true } },
      },
    });
    if (!promo) {
      return null;
    }
    const now = Date.now();
    if (promo.startsAt.getTime() > now || promo.endsAt.getTime() < now) {
      return null;
    }
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        professionalId: true,
        services: { select: { serviceId: true, priceSnapshot: true } },
      },
    });
    if (!appt || appt.professionalId !== promo.professionalId) {
      return null; // promo de otro profesional
    }
    if (promo.maxRedemptions != null) {
      const used = await this.prisma.appointmentPromotion.count({ where: { promotionId: promo.id } });
      if (used >= promo.maxRedemptions) {
        return null;
      }
    }
    // Base = precio de los servicios cubiertos (o todos si la promo no restringe servicios).
    const promoServiceIds = new Set(promo.services.map((s) => s.serviceId));
    const covered =
      promoServiceIds.size === 0
        ? appt.services
        : appt.services.filter((s) => promoServiceIds.has(s.serviceId));
    const base = covered.reduce((acc, s) => acc.add(s.priceSnapshot.toString()), round2(0));
    if (base.lessThanOrEqualTo(0)) {
      return null; // la promo no cubre ningún servicio del turno
    }
    const raw =
      promo.discountType === 'PERCENTAGE'
        ? round2(base.mul(round2(promo.discountValue.toString())).div(100))
        : round2(promo.discountValue.toString());
    const discount = Decimal.min(raw, base); // nunca más que la base cubierta
    if (discount.lessThanOrEqualTo(0)) {
      return null;
    }
    return { promotionId: promo.id, discount, title: promo.title };
  }

  /** Registra el uso de una promo de servicio (idempotente por @unique(appointmentId)). */
  async recordProPromoUsage(
    promotionId: string,
    appointmentId: string,
    discount: Decimal,
  ): Promise<void> {
    try {
      await this.prisma.appointmentPromotion.create({
        data: { promotionId, appointmentId, discountApplied: discount.toFixed(2) },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return; // ya registrada (idempotente)
      }
      this.logger.error(`Registro de promo de servicio ${promotionId}/${appointmentId} falló: ${e}`);
    }
  }

  // ============================================= promo de alquiler del dueño

  private async requireOwner(userId: string) {
    const owner = await this.prisma.ownerProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!owner) {
      throw new ForbiddenException('No tenés perfil de dueño');
    }
    return owner;
  }

  async createRentalPromo(userId: string, dto: CreateRentalPromoDto) {
    const owner = await this.requireOwner(userId);
    if (new Date(dto.endsAt).getTime() <= new Date(dto.startsAt).getTime()) {
      throw new BadRequestException('endsAt debe ser posterior a startsAt');
    }
    const value = round2(dto.value);
    if (value.lessThanOrEqualTo(0)) {
      throw new BadRequestException('value debe ser > 0');
    }
    if (dto.promoType === 'PCT_OFF' && value.greaterThan(100)) {
      throw new BadRequestException('El porcentaje no puede superar 100');
    }
    if ((dto.eligibility ?? 'ALL_PROS') === 'MIN_RATING' && !dto.minRating) {
      throw new BadRequestException('MIN_RATING requiere minRating');
    }
    // venue/space deben ser del dueño.
    if (dto.venueId) {
      const v = await this.prisma.venue.count({ where: { id: dto.venueId, ownerId: owner.id } });
      if (v === 0) throw new BadRequestException('El venue no es tuyo');
    }
    if (dto.spaceId) {
      const s = await this.prisma.space.count({
        where: { id: dto.spaceId, venue: { ownerId: owner.id } },
      });
      if (s === 0) throw new BadRequestException('El espacio no es tuyo');
    }
    return this.prisma.spaceRentalPromo.create({
      data: {
        ownerId: owner.id,
        venueId: dto.venueId ?? null,
        spaceId: dto.spaceId ?? null,
        title: dto.title,
        promoType: dto.promoType,
        value: value.toFixed(2),
        eligibility: dto.eligibility ?? 'ALL_PROS',
        minRating: dto.minRating ? round2(dto.minRating).toFixed(2) : null,
        startsAt: new Date(dto.startsAt),
        endsAt: new Date(dto.endsAt),
        maxRedemptions: dto.maxRedemptions ?? null,
        oncePerPro: dto.oncePerPro ?? true,
      },
    });
  }

  async listMineRental(userId: string) {
    const owner = await this.requireOwner(userId);
    return this.prisma.spaceRentalPromo.findMany({
      where: { ownerId: owner.id },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { redemptions: true } } },
    });
  }

  async updateRentalPromo(userId: string, id: string, dto: UpdateRentalPromoDto) {
    const owner = await this.requireOwner(userId);
    const promo = await this.prisma.spaceRentalPromo.findUnique({ where: { id }, select: { ownerId: true } });
    if (!promo || promo.ownerId !== owner.id) {
      throw new NotFoundException('Promo no encontrada');
    }
    return this.prisma.spaceRentalPromo.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.endsAt !== undefined ? { endsAt: new Date(dto.endsAt) } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.maxRedemptions !== undefined ? { maxRedemptions: dto.maxRedemptions } : {}),
      },
    });
  }

  async removeRentalPromo(userId: string, id: string) {
    const owner = await this.requireOwner(userId);
    const promo = await this.prisma.spaceRentalPromo.findUnique({ where: { id }, select: { ownerId: true } });
    if (!promo || promo.ownerId !== owner.id) {
      throw new NotFoundException('Promo no encontrada');
    }
    try {
      await this.prisma.spaceRentalPromo.delete({ where: { id } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
        // Tiene canjes (RentalPromoRedemption, Restrict) → no destruir el historial: desactivar.
        throw new BadRequestException('La promo ya tiene canjes; desactivala (isActive:false) en vez de borrarla');
      }
      throw e;
    }
    return { deleted: true };
  }

  /** Previsualiza la mejor promo de alquiler para el PROPIO bloque del pro (chequea propiedad). */
  async previewRentalPromo(userId: string, spaceBookingId: string) {
    const b = await this.prisma.spaceBooking.findUnique({
      where: { id: spaceBookingId },
      select: { professional: { select: { userId: true } } },
    });
    if (!b || b.professional.userId !== userId) {
      throw new NotFoundException('Reserva no encontrada');
    }
    return this.resolveRentalPromo(spaceBookingId);
  }

  /**
   * Reserva ATÓMICAMENTE una promo de alquiler para un bloque y devuelve el descuento a aplicar (o
   * null si oncePerPro/maxRedemptions ya se agotaron). Serializa canjes concurrentes con `FOR UPDATE`
   * sobre la SpaceRentalPromo → los topes son autoritativos (no check-then-write). Idempotente por
   * @unique(spaceBookingId). DEBE llamarse ANTES de aplicar el descuento.
   */
  async reserveRentalRedemption(
    promoId: string,
    spaceBookingId: string,
    professionalId: string,
    discount: Decimal,
  ): Promise<Decimal | null> {
    return this.prisma.$transaction(async (db) => {
      const existing = await db.rentalPromoRedemption.findUnique({
        where: { spaceBookingId },
        select: { discountApplied: true },
      });
      if (existing) {
        return round2(existing.discountApplied.toString()); // idempotente por bloque
      }
      await db.$queryRaw(Prisma.sql`SELECT id FROM "SpaceRentalPromo" WHERE id = ${promoId} FOR UPDATE`);
      const promo = await db.spaceRentalPromo.findUnique({
        where: { id: promoId },
        select: { oncePerPro: true, maxRedemptions: true },
      });
      if (!promo) {
        return null;
      }
      if (promo.oncePerPro) {
        const byPro = await db.rentalPromoRedemption.count({ where: { promoId, professionalId } });
        if (byPro > 0) {
          return null; // ya canjeada por este pro (autoritativo bajo lock)
        }
      }
      if (promo.maxRedemptions != null) {
        const total = await db.rentalPromoRedemption.count({ where: { promoId } });
        if (total >= promo.maxRedemptions) {
          return null;
        }
      }
      try {
        await db.rentalPromoRedemption.create({
          data: { promoId, spaceBookingId, professionalId, discountApplied: discount.toFixed(2) },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          return round2(discount); // carrera en el mismo bloque → ya registrado
        }
        throw e;
      }
      return round2(discount);
    });
  }

  /**
   * Mejor promo de alquiler aplicable a un bloque (read-only). Descuento sobre el alquiler REAL
   * (actualHours × pricePerHour). Devuelve null si ninguna aplica. Owner-funded.
   */
  async resolveRentalPromo(
    spaceBookingId: string,
  ): Promise<{ promoId: string; discount: Decimal; professionalId: string } | null> {
    const booking = await this.prisma.spaceBooking.findUnique({
      where: { id: spaceBookingId },
      select: {
        id: true,
        professionalId: true,
        actualHours: true,
        bookedHours: true,
        pricePerHour: true,
        spaceId: true,
        space: { select: { venueId: true, venue: { select: { ownerId: true } } } },
        professional: { select: { isVerified: true, averageRating: true } },
      },
    });
    if (!booking) {
      return null;
    }
    const now = new Date();
    const promos = await this.prisma.spaceRentalPromo.findMany({
      where: {
        isActive: true,
        startsAt: { lte: now },
        endsAt: { gte: now },
        OR: [
          { spaceId: booking.spaceId },
          { spaceId: null, venueId: booking.space.venueId },
          { spaceId: null, venueId: null, ownerId: booking.space.venue.ownerId },
        ],
      },
    });
    if (promos.length === 0) {
      return null;
    }
    const rating = Number(booking.professional.averageRating);
    const hours = round2((booking.actualHours ?? booking.bookedHours).toString());
    const pph = round2(booking.pricePerHour.toString());
    const base = round2(hours.mul(pph)); // = alquiler real del bloque
    if (base.lessThanOrEqualTo(0)) {
      return null;
    }
    let best: { promoId: string; discount: Decimal; professionalId: string } | null = null;
    for (const p of promos) {
      if (p.eligibility === 'VERIFIED_ONLY' && !booking.professional.isVerified) {
        continue;
      }
      if (p.eligibility === 'MIN_RATING' && rating < Number(p.minRating ?? 0)) {
        continue;
      }
      if (p.eligibility === 'NEW_TO_VENUE') {
        const prior = await this.prisma.spaceBooking.count({
          where: {
            professionalId: booking.professionalId,
            id: { not: booking.id },
            space: { venueId: booking.space.venueId },
            status: { in: ACTIVE_BOOKING },
          },
        });
        if (prior > 0) {
          continue;
        }
      }
      if (p.oncePerPro) {
        const used = await this.prisma.rentalPromoRedemption.count({
          where: { promoId: p.id, professionalId: booking.professionalId },
        });
        if (used > 0) {
          continue;
        }
      }
      if (p.maxRedemptions != null) {
        const total = await this.prisma.rentalPromoRedemption.count({ where: { promoId: p.id } });
        if (total >= p.maxRedemptions) {
          continue;
        }
      }
      const pval = round2(p.value.toString());
      let d = round2(0);
      if (p.promoType === 'PCT_OFF') {
        d = round2(base.mul(pval).div(100));
      } else if (p.promoType === 'FIXED_OFF') {
        d = Decimal.min(pval, base);
      } else if (p.promoType === 'FIRST_HOUR_FREE') {
        d = round2(Decimal.min(new Decimal(1), hours).mul(pph));
      } else if (p.promoType === 'FIRST_N_HOURS_FREE') {
        d = round2(Decimal.min(pval, hours).mul(pph));
      }
      d = Decimal.min(d, base); // nunca más que el alquiler
      if (d.greaterThan(0) && (!best || d.greaterThan(best.discount))) {
        best = { promoId: p.id, discount: d, professionalId: booking.professionalId };
      }
    }
    return best;
  }

  /** Registra el canje de una promo de alquiler (idempotente por @unique(spaceBookingId)). */
  async recordRentalPromoRedemption(
    promoId: string,
    spaceBookingId: string,
    professionalId: string,
    discount: Decimal,
  ): Promise<void> {
    try {
      await this.prisma.rentalPromoRedemption.create({
        data: { promoId, spaceBookingId, professionalId, discountApplied: discount.toFixed(2) },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return; // ya registrada (idempotente)
      }
      this.logger.error(`Registro de canje de alquiler ${promoId}/${spaceBookingId} falló: ${e}`);
    }
  }
}
