import { BadRequestException, Injectable } from '@nestjs/common';
import { SpaceBookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isWithinWeeklyAvailability } from './availability.util';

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
}

const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_CANDIDATE_SPACES = 200;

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
    if (!query.venueId && !query.city) {
      throw new BadRequestException('Especificá venueId o city');
    }
    if (end.getTime() - start.getTime() > MAX_WINDOW_MS) {
      throw new BadRequestException('La ventana no puede superar las 24 horas');
    }

    const spaces = await this.prisma.space.findMany({
      where: {
        status: 'ACTIVE',
        venue: {
          status: 'ACTIVE',
          ...(query.venueId ? { id: query.venueId } : {}),
          ...(query.city ? { city: query.city } : {}),
        },
      },
      include: { venue: true, availability: true, exceptions: true },
      take: MAX_CANDIDATE_SPACES,
    });

    const available = [];
    for (const space of spaces) {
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
