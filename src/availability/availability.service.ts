import { BadRequestException, Injectable } from '@nestjs/common';
import { Space, SpaceBookingStatus, Venue } from '@prisma/client';
import { haversineKm } from '../common/util/haversine';
import { PrismaService } from '../prisma/prisma.service';
import { isWithinWeeklyAvailability } from './availability.util';

export interface AvailableSpaceResult {
  spaceId: string;
  spaceName: string;
  spaceType: Space['spaceType'];
  basePriceHour: Space['basePriceHour'];
  autoApprove: boolean;
  distanceKm: number | null;
  /** Fotos del espacio (la principal primero) para que el pro vea qué está alquilando. */
  photos: { id: string; url: string; isPrimary: boolean }[];
  /** Rubros habilitados del espacio (vacío = apto para cualquiera). */
  categories: { id: string; name: string; slug: string }[];
  venue: {
    id: string;
    name: string;
    address: string;
    city: string;
    lat: Venue['lat'];
    lng: Venue['lng'];
    timezone: string;
  };
}

/** Estados de SpaceBooking que ocupan el slot (coinciden con la constraint EXCLUDE). */
const BLOCKING_STATUSES: SpaceBookingStatus[] = [
  SpaceBookingStatus.HELD,
  SpaceBookingStatus.CONFIRMED,
  SpaceBookingStatus.IN_PROGRESS,
];

interface AvailabilityQuery {
  start: Date;
  end: Date;
  venueId?: string;
  city?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  categoryId?: string;
}

const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_CANDIDATE_SPACES = 200;
const DEFAULT_RADIUS_KM = 15;

/**
 * Cálculo de espacios libres para un horario absoluto (UTC). Cruza disponibilidad semanal
 * (DST-safe vía Venue.timezone), excepciones y reservas existentes. Es LECTURA; la reserva
 * real la sigue protegiendo la constraint EXCLUDE en el insert (CLAUDE.md §5).
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async findAvailableSpaces(query: AvailabilityQuery) {
    const { start, end } = query;
    if (!(start instanceof Date) || Number.isNaN(start.getTime()) || end <= start) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    const hasGeo = query.lat !== undefined && query.lng !== undefined;
    if (!query.venueId && !query.city && !hasGeo) {
      throw new BadRequestException('Especificá venueId, city, o lat/lng');
    }
    if (end.getTime() - start.getTime() > MAX_WINDOW_MS) {
      throw new BadRequestException('La ventana no puede superar las 24 horas');
    }
    const radiusKm = query.radiusKm ?? DEFAULT_RADIUS_KM;

    const spaces = await this.prisma.space.findMany({
      where: {
        status: 'ACTIVE',
        venue: {
          status: 'ACTIVE',
          ...(query.venueId ? { id: query.venueId } : {}),
          ...(query.city ? { city: query.city } : {}),
        },
        // Filtro por rubro: un barbero no quiere ver camillas de estética. Los espacios sin
        // rubro declarado se consideran de uso general y NO se ocultan (si los excluyéramos,
        // un dueño que todavía no clasificó su espacio quedaría invisible).
        ...(query.categoryId
          ? { OR: [{ categories: { some: { categoryId: query.categoryId } } }, { categories: { none: {} } }] }
          : {}),
      },
      include: {
        venue: true,
        availability: true,
        exceptions: true,
        photos: {
          select: { id: true, url: true, isPrimary: true },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
        },
        categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
      },
      take: MAX_CANDIDATE_SPACES,
    });

    const available: AvailableSpaceResult[] = [];
    for (const space of spaces) {
      let distanceKm: number | null = null;
      if (hasGeo) {
        distanceKm = haversineKm(
          query.lat as number,
          query.lng as number,
          Number(space.venue.lat),
          Number(space.venue.lng),
        );
        // Fuera del radio pedido: ni molestamos con el chequeo de disponibilidad (más caro).
        if (distanceKm > radiusKm) {
          continue;
        }
      }
      if (!isWithinWeeklyAvailability(space, start, end)) {
        continue;
      }
      if (await this.hasBookingOverlap(space.id, start, end)) {
        continue;
      }
      available.push({
        spaceId: space.id,
        spaceName: space.name,
        spaceType: space.spaceType,
        basePriceHour: space.basePriceHour,
        autoApprove: space.autoApprove,
        distanceKm,
        photos: space.photos,
        categories: space.categories.map((c) => c.category),
        venue: {
          id: space.venue.id,
          name: space.venue.name,
          address: space.venue.address,
          city: space.venue.city,
          lat: space.venue.lat,
          lng: space.venue.lng,
          timezone: space.venue.timezone,
        },
      });
    }
    if (hasGeo) {
      available.sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number));
    }
    return available;
  }

  private async hasBookingOverlap(spaceId: string, start: Date, end: Date): Promise<boolean> {
    const conflict = await this.prisma.spaceBooking.findFirst({
      where: {
        spaceId,
        status: { in: BLOCKING_STATUSES },
        startDatetime: { lt: end },
        endDatetime: { gt: start },
      },
      select: { id: true },
    });
    return conflict !== null;
  }
}
