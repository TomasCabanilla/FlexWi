import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OwnerProfile, Space, Venue, VenueStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddExceptionDto,
  CreateSpaceDto,
  CreateVenueDto,
  SetWeeklyAvailabilityDto,
  UpdateSpaceDto,
  UpdateVenueDto,
} from './dto/venue.dto';

const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';

/**
 * Venues + Spaces + disponibilidad semanal/excepciones. Todo owner-scoped: un dueño solo
 * gestiona sus venues y los espacios dentro de ellos (autorización a nivel objeto, §4).
 *
 * Decisión MVP: el venue se crea ACTIVE (auto-onboarding; el KYC gatea al dueño, no a cada
 * local). El dueño puede pasarlo a INACTIVE. (Alternativa: alta gateada por admin — pendiente.)
 */
@Injectable()
export class VenuesService {
  constructor(private readonly prisma: PrismaService) {}

  // -------------------------------------------------------------- venues

  async createVenue(userId: string, dto: CreateVenueDto): Promise<Venue> {
    const owner = await this.requireOwner(userId);
    return this.prisma.venue.create({
      data: {
        ownerId: owner.id,
        name: dto.name,
        address: dto.address,
        city: dto.city,
        timezone: dto.timezone ?? DEFAULT_TZ,
        lat: dto.lat,
        lng: dto.lng,
        status: VenueStatus.ACTIVE,
      },
    });
  }

  async listMyVenues(userId: string): Promise<Venue[]> {
    const owner = await this.requireOwner(userId);
    return this.prisma.venue.findMany({
      where: { ownerId: owner.id },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getMyVenue(userId: string, venueId: string): Promise<Venue> {
    return this.requireOwnVenue(userId, venueId);
  }

  async updateVenue(userId: string, venueId: string, dto: UpdateVenueDto): Promise<Venue> {
    await this.requireOwnVenue(userId, venueId);
    return this.prisma.venue.update({
      where: { id: venueId },
      data: {
        name: dto.name,
        address: dto.address,
        city: dto.city,
        timezone: dto.timezone,
        lat: dto.lat,
        lng: dto.lng,
      },
    });
  }

  async setVenueStatus(userId: string, venueId: string, status: VenueStatus): Promise<Venue> {
    await this.requireOwnVenue(userId, venueId);
    return this.prisma.venue.update({ where: { id: venueId }, data: { status } });
  }

  // -------------------------------------------------------------- spaces

  async createSpace(userId: string, venueId: string, dto: CreateSpaceDto): Promise<Space> {
    await this.requireOwnVenue(userId, venueId);
    return this.prisma.space.create({
      data: {
        venueId,
        name: dto.name,
        spaceType: dto.spaceType,
        capacity: dto.capacity ?? 1,
        basePriceHour: dto.basePriceHour,
        autoApprove: dto.autoApprove ?? true,
      },
    });
  }

  async listSpaces(userId: string, venueId: string): Promise<Space[]> {
    await this.requireOwnVenue(userId, venueId);
    return this.prisma.space.findMany({ where: { venueId }, orderBy: { createdAt: 'asc' } });
  }

  async updateSpace(userId: string, spaceId: string, dto: UpdateSpaceDto): Promise<Space> {
    await this.requireOwnSpace(userId, spaceId);
    return this.prisma.space.update({
      where: { id: spaceId },
      data: {
        name: dto.name,
        spaceType: dto.spaceType,
        capacity: dto.capacity,
        basePriceHour: dto.basePriceHour,
        autoApprove: dto.autoApprove,
        status: dto.status,
      },
    });
  }

  // ------------------------------------------------- disponibilidad espacio

  async setWeeklyAvailability(userId: string, spaceId: string, dto: SetWeeklyAvailabilityDto) {
    await this.requireOwnSpace(userId, spaceId);
    // Reemplazo total: borra el horario actual y vuelve a crear (operación atómica).
    await this.prisma.$transaction([
      this.prisma.spaceAvailability.deleteMany({ where: { spaceId } }),
      this.prisma.spaceAvailability.createMany({
        data: dto.slots.map((s) => ({
          spaceId,
          dayOfWeek: s.dayOfWeek,
          openTime: s.openTime,
          closeTime: s.closeTime,
          isAvailable: s.isAvailable ?? true,
          priceMultiplier: s.priceMultiplier ?? 1.0,
        })),
      }),
    ]);
    return this.getSpaceAvailability(userId, spaceId);
  }

  async addException(userId: string, spaceId: string, dto: AddExceptionDto) {
    await this.requireOwnSpace(userId, spaceId);
    return this.prisma.spaceAvailabilityException.create({
      data: {
        spaceId,
        exceptionDate: new Date(`${dto.exceptionDate}T00:00:00.000Z`),
        isAvailable: dto.isAvailable,
        reason: dto.reason,
      },
    });
  }

  async getSpaceAvailability(userId: string, spaceId: string) {
    await this.requireOwnSpace(userId, spaceId);
    const [weekly, exceptions] = await Promise.all([
      this.prisma.spaceAvailability.findMany({ where: { spaceId }, orderBy: { dayOfWeek: 'asc' } }),
      this.prisma.spaceAvailabilityException.findMany({
        where: { spaceId },
        orderBy: { exceptionDate: 'asc' },
      }),
    ]);
    return { weekly, exceptions };
  }

  // ------------------------------------------------------------- internals

  private async requireOwner(userId: string): Promise<OwnerProfile> {
    const owner = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (!owner) {
      throw new NotFoundException('No tenés perfil de dueño');
    }
    return owner;
  }

  private async requireOwnVenue(userId: string, venueId: string): Promise<Venue> {
    const owner = await this.requireOwner(userId);
    const venue = await this.prisma.venue.findUnique({ where: { id: venueId } });
    if (!venue) {
      throw new NotFoundException('Venue no encontrado');
    }
    if (venue.ownerId !== owner.id) {
      throw new ForbiddenException('Ese venue no es tuyo');
    }
    return venue;
  }

  private async requireOwnSpace(userId: string, spaceId: string): Promise<Space> {
    const owner = await this.requireOwner(userId);
    const space = await this.prisma.space.findUnique({
      where: { id: spaceId },
      include: { venue: { select: { ownerId: true } } },
    });
    if (!space) {
      throw new NotFoundException('Espacio no encontrado');
    }
    if (space.venue.ownerId !== owner.id) {
      throw new ForbiddenException('Ese espacio no es tuyo');
    }
    return space;
  }
}
