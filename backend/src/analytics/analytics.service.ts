import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OwnerProfile, ProfessionalProfile } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyticsRangeQueryDto } from './dto/analytics.dto';

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 366;
const DEFAULT_RANGE_DAYS = 30;
const MAX_VENUES_PER_REPORT = 100;

/** Convierte un Decimal/imprecise a number redondeado a 2 (valores de REPORTE, no de dinero movido). */
function money(value: unknown): number {
  return Math.round(Number(value ?? 0) * 100) / 100;
}

/**
 * Analytics (Paso 8). Agregación EN VIVO sobre los datos de booking ya existentes
 * (Appointment.totalAmount = valor del servicio; SpaceBooking.totalAmount = alquiler). Lo
 * monetario es **estimado** hasta Paso 5 (los importes capturados reales vivirán en el ledger).
 * Autorización a nivel objeto: el dueño solo ve sus venues; el pro solo sus datos.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private resolveRange(q: AnalyticsRangeQueryDto): { from: Date; to: Date } {
    const to = q.to ? new Date(q.to) : new Date();
    let from = q.from ? new Date(q.from) : new Date(to.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
    if (from > to) {
      from = new Date(to.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
    }
    // Acota la ventana máxima (anti-DoS).
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
      from = new Date(to.getTime() - MAX_RANGE_DAYS * DAY_MS);
    }
    return { from, to };
  }

  // ----------------------------------------------------------------- dueño

  async ownerOverview(userId: string, q: AnalyticsRangeQueryDto) {
    const owner = await this.requireOwner(userId);
    const { from, to } = this.resolveRange(q);
    // Cap de venues procesados: el desglose corre 1 agregado por venue → acotar evita un N+1
    // amplificado si una cuenta crea muchísimos venues (anti-DoS).
    const venues = await this.prisma.venue.findMany({
      where: { ownerId: owner.id, ...(q.venueId ? { id: q.venueId } : {}) },
      select: { id: true, name: true },
      take: MAX_VENUES_PER_REPORT,
    });
    if (venues.length === 0) {
      return { range: { from, to }, totalBookings: 0, grossRentalRevenue: 0, rentalHours: 0, avgTicket: 0, venues: [] };
    }
    const venueIds = venues.map((v) => v.id);
    const baseWhere = {
      space: { venueId: { in: venueIds } },
      status: 'COMPLETED' as const,
      endDatetime: { gte: from, lte: to },
    };
    const agg = await this.prisma.spaceBooking.aggregate({
      where: baseWhere,
      _count: { _all: true },
      _sum: { totalAmount: true, actualHours: true },
    });
    const totalBookings = agg._count._all;
    const grossRentalRevenue = money(agg._sum.totalAmount);

    // Desglose por venue (los venues de un dueño son pocos → loop acotado).
    const perVenue = await Promise.all(
      venues.map(async (v) => {
        const a = await this.prisma.spaceBooking.aggregate({
          where: { space: { venueId: v.id }, status: 'COMPLETED', endDatetime: { gte: from, lte: to } },
          _count: { _all: true },
          _sum: { totalAmount: true, actualHours: true },
        });
        return {
          venueId: v.id,
          name: v.name,
          bookings: a._count._all,
          grossRevenue: money(a._sum.totalAmount),
          rentalHours: money(a._sum.actualHours),
        };
      }),
    );

    return {
      range: { from, to },
      totalBookings,
      grossRentalRevenue,
      rentalHours: money(agg._sum.actualHours),
      avgTicket: totalBookings ? money(grossRentalRevenue / totalBookings) : 0,
      venues: perVenue,
    };
  }

  /** Demanda por franja (día de semana × hora) de los venues del dueño → sugiere horas pico. */
  async ownerDemand(userId: string, q: AnalyticsRangeQueryDto) {
    const owner = await this.requireOwner(userId);
    const { from, to } = this.resolveRange(q);
    const venues = await this.prisma.venue.findMany({
      where: { ownerId: owner.id, ...(q.venueId ? { id: q.venueId } : {}) },
      select: { id: true },
      take: MAX_VENUES_PER_REPORT,
    });
    const venueIds = venues.map((v) => v.id);
    if (venueIds.length === 0) {
      return { range: { from, to }, buckets: [] };
    }
    // Demanda = ocupación por franja de INICIO (startDatetime): es a propósito distinto del
    // ingreso (que se reconoce al completar, endDatetime) — acá importa cuándo arranca el uso.
    const bookings = await this.prisma.spaceBooking.findMany({
      where: {
        space: { venueId: { in: venueIds } },
        status: { in: ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'] },
        startDatetime: { gte: from, lte: to },
      },
      select: { startDatetime: true },
      take: 5000,
    });
    const counts = new Map<string, number>();
    for (const b of bookings) {
      const key = `${b.startDatetime.getUTCDay()}-${b.startDatetime.getUTCHours()}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const buckets = [...counts.entries()]
      .map(([key, count]) => {
        const [dayOfWeek, hour] = key.split('-').map(Number);
        return { dayOfWeek, hour, bookings: count };
      })
      .sort((a, b) => b.bookings - a.bookings);
    return { range: { from, to }, buckets };
  }

  // ----------------------------------------------------------- profesional

  async professionalOverview(userId: string, q: AnalyticsRangeQueryDto) {
    const pro = await this.requireProfessional(userId);
    const { from, to } = this.resolveRange(q);
    const inRange = { professionalId: pro.id, startDatetime: { gte: from, lte: to } };

    const [completed, gross, byStatus, profile] = await Promise.all([
      this.prisma.appointment.count({ where: { ...inRange, status: 'COMPLETED' } }),
      this.prisma.appointment.aggregate({
        where: { ...inRange, status: 'COMPLETED' },
        _sum: { totalAmount: true },
      }),
      this.prisma.appointment.groupBy({ by: ['status'], where: inRange, _count: { _all: true } }),
      this.prisma.professionalProfile.findUnique({
        where: { id: pro.id },
        select: { averageRating: true, totalReviews: true, commissionRate: true, commissionTier: true },
      }),
    ]);

    const grossServiceValue = money(gross._sum.totalAmount);
    // `commissionRate` del perfil = tasa efectiva vigente (los hitos de comisión que la reducen
    // viven en Paso 5; cuando existan, actualizan este campo). Acá la comisión es ESTIMADA.
    const commissionRate = Number(profile?.commissionRate ?? 0.15);
    const estimatedCommission = money(grossServiceValue * commissionRate);
    const completedCount = byStatus.find((s) => s.status === 'COMPLETED')?._count._all ?? 0;
    const noShow = byStatus.find((s) => s.status === 'NO_SHOW')?._count._all ?? 0;
    // Tasa de no-show sobre turnos ENTREGADOS (completados + no-shows), no sobre el pipeline
    // entero (incluir REQUESTED/CANCELLED/EXPIRED desinflaría artificialmente la tasa).
    const delivered = completedCount + noShow;

    return {
      range: { from, to },
      completedAppointments: completed,
      grossServiceValue,
      estimatedCommission,
      estimatedNet: money(grossServiceValue - estimatedCommission),
      commissionRate,
      commissionTier: profile?.commissionTier ?? 'STANDARD',
      averageRating: Number(profile?.averageRating ?? 0),
      totalReviews: profile?.totalReviews ?? 0,
      noShowRate: delivered ? Math.round((noShow / delivered) * 10000) / 10000 : 0,
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count._all })),
    };
  }

  // ------------------------------------------------------------- plataforma (admin)

  async adminOverview(q: AnalyticsRangeQueryDto) {
    const { from, to } = this.resolveRange(q);
    // Pipeline (breakdown por estado) por startDatetime; INGRESOS por endDatetime (se reconocen
    // al completar) → servicio y alquiler caen en el mismo período (reconciliación consistente).
    const apptInRange = { startDatetime: { gte: from, lte: to } };
    const revenueInRange = { endDatetime: { gte: from, lte: to } };

    const [
      usersByStatus,
      usersByRole,
      activeVenues,
      activeSpaces,
      apptByStatus,
      gmvAgg,
      rentalAgg,
      reviewAgg,
      openDisputes,
      pendingProDocs,
      pendingOwnerDocs,
      pendingRoles,
      pointsAgg,
    ] = await Promise.all([
      this.prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.user.groupBy({ by: ['activeRole'], _count: { _all: true } }),
      this.prisma.venue.count({ where: { status: 'ACTIVE' } }),
      this.prisma.space.count({ where: { status: 'ACTIVE' } }),
      this.prisma.appointment.groupBy({ by: ['status'], where: apptInRange, _count: { _all: true } }),
      this.prisma.appointment.aggregate({
        where: { ...revenueInRange, status: 'COMPLETED' },
        _sum: { totalAmount: true },
      }),
      this.prisma.spaceBooking.aggregate({
        where: { ...revenueInRange, status: 'COMPLETED' },
        _sum: { totalAmount: true },
      }),
      this.prisma.review.aggregate({
        where: { createdAt: { gte: from, lte: to } },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.spaceBooking.count({ where: { disputeStatus: 'OPEN' } }),
      this.prisma.professionalDocument.count({ where: { status: 'PENDING' } }),
      this.prisma.ownerDocument.count({ where: { status: 'PENDING' } }),
      this.prisma.userRoleAssignment.count({ where: { status: 'PENDING' } }),
      this.prisma.clientProfile.aggregate({ _sum: { pointsBalance: true } }),
    ]);

    const serviceGmv = money(gmvAgg._sum.totalAmount);
    const defaultRate = this.config.get<number>('mp.platformFeeDefault') ?? 0.15;

    return {
      range: { from, to },
      users: {
        byStatus: usersByStatus.map((u) => ({ status: u.status, count: u._count._all })),
        byActiveRole: usersByRole.map((u) => ({ role: u.activeRole, count: u._count._all })),
      },
      catalog: { activeVenues, activeSpaces },
      appointments: apptByStatus.map((a) => ({ status: a.status, count: a._count._all })),
      money: {
        serviceGmv,
        estimatedCommission: money(serviceGmv * defaultRate),
        estimatedCommissionRate: defaultRate,
        rentalRevenue: money(rentalAgg._sum.totalAmount),
        note: 'Estimado desde booking; los importes capturados reales llegan en Paso 5 (ledger).',
      },
      reviews: {
        count: reviewAgg._count._all,
        avgRating: Math.round(Number(reviewAgg._avg.rating ?? 0) * 100) / 100,
      },
      loyalty: { outstandingPoints: pointsAgg._sum.pointsBalance ?? 0 },
      queues: {
        openDisputes,
        pendingKycDocuments: pendingProDocs + pendingOwnerDocs,
        pendingRoleRequests: pendingRoles,
      },
    };
  }

  // ------------------------------------------------------------- internals

  private async requireOwner(userId: string): Promise<OwnerProfile> {
    const owner = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (!owner) {
      throw new ForbiddenException('No tenés perfil de dueño');
    }
    return owner;
  }

  private async requireProfessional(userId: string): Promise<ProfessionalProfile> {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }
}
