import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OwnerProfile, Space, Venue, VenueStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddExceptionDto,
  AddSpacePhotoDto,
  CreateSpaceDto,
  CreateVenueDto,
  CreateVenueFullDto,
  MAX_SPACE_PHOTOS,
  SetWeeklyAvailabilityDto,
  UpdateSpaceDto,
  UpdateVenueDto,
} from './dto/venue.dto';

const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Normaliza características: recorta, descarta vacías y deduplica sin distinguir mayúsculas. */
function dedupeTrimmed(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

/**
 * Rechaza horarios inválidos o superpuestos dentro del mismo día.
 *
 * Sin esto se podía guardar "09:00–18:00" y "10:00–12:00" el mismo lunes, y el buscador de
 * disponibilidad devolvía el espacio duplicado. El cierre también tiene que ser posterior a
 * la apertura: un bloque invertido nunca matchea y el dueño no entiende por qué nadie reserva.
 */
function assertNoOverlappingSlots(
  slots: { dayOfWeek: number; openTime: string; closeTime: string }[],
  label: string,
): void {
  const byDay = new Map<number, { from: number; to: number }[]>();
  for (const slot of slots) {
    const from = toMinutes(slot.openTime);
    const to = toMinutes(slot.closeTime);
    if (to <= from) {
      throw new BadRequestException(
        `En "${label}", el horario ${slot.openTime}–${slot.closeTime} termina antes de empezar`,
      );
    }
    const day = byDay.get(slot.dayOfWeek) ?? [];
    if (day.some((r) => from < r.to && to > r.from)) {
      throw new BadRequestException(`En "${label}" hay dos horarios superpuestos el mismo día`);
    }
    day.push({ from, to });
    byDay.set(slot.dayOfWeek, day);
  }
}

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

  /**
   * Alta completa: local + espacios + fotos + características + rubros + horarios, todo en
   * una transacción. Sin esto el dueño tenía que encadenar cuatro pantallas distintas y un
   * fallo a mitad de camino le dejaba un local publicado pero inalquilable (sin horarios o
   * sin precio). Acá, o entra entero, o no entra nada.
   */
  async createVenueFull(userId: string, dto: CreateVenueFullDto): Promise<Venue> {
    const owner = await this.requireOwner(userId);

    // Validamos los rubros contra el catálogo ANTES de abrir la transacción: si el cliente
    // manda un id inventado queremos un 400 claro, no una FK violation opaca.
    const categoryIds = [...new Set(dto.spaces.flatMap((s) => s.categoryIds ?? []))];
    if (categoryIds.length > 0) {
      const found = await this.prisma.category.count({ where: { id: { in: categoryIds } } });
      if (found !== categoryIds.length) {
        throw new BadRequestException('Alguno de los rubros seleccionados no existe');
      }
    }

    for (const space of dto.spaces) {
      assertNoOverlappingSlots(space.availability ?? [], space.name);
    }

    return this.prisma.$transaction(async (tx) => {
      const venue = await tx.venue.create({
        data: {
          ownerId: owner.id,
          name: dto.name,
          description: dto.description?.trim() || null,
          address: dto.address,
          city: dto.city,
          timezone: dto.timezone ?? DEFAULT_TZ,
          lat: dto.lat,
          lng: dto.lng,
          status: VenueStatus.ACTIVE,
        },
      });

      for (const s of dto.spaces) {
        await tx.space.create({
          data: {
            venueId: venue.id,
            name: s.name,
            spaceType: s.spaceType,
            capacity: s.capacity ?? 1,
            basePriceHour: s.basePriceHour,
            autoApprove: s.autoApprove ?? true,
            // La primera foto es la portada; el resto conserva el orden en que las cargó.
            photos: {
              create: (s.photos ?? []).slice(0, MAX_SPACE_PHOTOS).map((url, i) => ({
                url,
                isPrimary: i === 0,
                sortOrder: i,
              })),
            },
            amenities: {
              create: dedupeTrimmed(s.amenities ?? []).map((name) => ({ name })),
            },
            categories: {
              create: [...new Set(s.categoryIds ?? [])].map((categoryId) => ({ categoryId })),
            },
            availability: {
              create: (s.availability ?? []).map((slot) => ({
                dayOfWeek: slot.dayOfWeek,
                openTime: slot.openTime,
                closeTime: slot.closeTime,
                isAvailable: slot.isAvailable ?? true,
                priceMultiplier: slot.priceMultiplier ?? 1,
              })),
            },
          },
        });
      }

      return venue;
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
        // Distinguimos "no vino el campo" de "lo vaciaron": undefined no toca, "" borra.
        description: dto.description === undefined ? undefined : dto.description.trim() || null,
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

  /**
   * Espacios del venue con todo lo que la pantalla del dueño necesita mostrar de un vistazo:
   * portada, características, rubros y si tiene horarios cargados. Sin esto la UI tenía que
   * pedir cada relación por separado por cada espacio (waterfall de N+1 requests).
   */
  async listSpaces(userId: string, venueId: string) {
    await this.requireOwnVenue(userId, venueId);
    return this.prisma.space.findMany({
      where: { venueId },
      orderBy: { createdAt: 'asc' },
      include: {
        photos: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
        amenities: { select: { id: true, name: true } },
        categories: { select: { category: { select: { id: true, name: true, slug: true } } } },
        _count: { select: { availability: true } },
      },
    });
  }

  /**
   * Reservas (alquileres) de los espacios de este venue — para que el dueño vea ocupación y
   * pueda abrir una disputa (POST /rentals/:id/dispute) sobre un bloque puntual.
   */
  async listBookings(userId: string, venueId: string) {
    await this.requireOwnVenue(userId, venueId);
    return this.prisma.spaceBooking.findMany({
      where: { space: { venueId } },
      orderBy: { startDatetime: 'desc' },
      take: 100,
      include: {
        space: { select: { name: true } },
        professional: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
  }

  async updateSpace(userId: string, spaceId: string, dto: UpdateSpaceDto): Promise<Space> {
    await this.requireOwnSpace(userId, spaceId);

    if (dto.categoryIds?.length) {
      const found = await this.prisma.category.count({ where: { id: { in: dto.categoryIds } } });
      if (found !== new Set(dto.categoryIds).size) {
        throw new BadRequestException('Alguno de los rubros seleccionados no existe');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // Características y rubros son reemplazo total: llega el estado final, no un diff.
      if (dto.amenities) {
        await tx.spaceAmenity.deleteMany({ where: { spaceId } });
        const names = dedupeTrimmed(dto.amenities);
        if (names.length > 0) {
          await tx.spaceAmenity.createMany({ data: names.map((name) => ({ spaceId, name })) });
        }
      }
      if (dto.categoryIds) {
        await tx.spaceCategory.deleteMany({ where: { spaceId } });
        const ids = [...new Set(dto.categoryIds)];
        if (ids.length > 0) {
          await tx.spaceCategory.createMany({
            data: ids.map((categoryId) => ({ spaceId, categoryId })),
          });
        }
      }
      return tx.space.update({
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
    });
  }

  // ------------------------------------------------------- fotos del espacio

  async listSpacePhotos(userId: string, spaceId: string) {
    await this.requireOwnSpace(userId, spaceId);
    return this.prisma.spacePhoto.findMany({
      where: { spaceId },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    });
  }

  /**
   * Agrega una foto al espacio (tope MAX_SPACE_PHOTOS). Guardamos URL, no el binario: el
   * upload a storage privado está reservado para KYC; estas fotos son públicas por diseño
   * (las ve cualquier profesional buscando dónde alquilar).
   */
  async addSpacePhoto(userId: string, spaceId: string, dto: AddSpacePhotoDto) {
    await this.requireOwnSpace(userId, spaceId);
    const count = await this.prisma.spacePhoto.count({ where: { spaceId } });
    if (count >= MAX_SPACE_PHOTOS) {
      throw new BadRequestException(`Podés subir hasta ${MAX_SPACE_PHOTOS} fotos por espacio`);
    }
    // La primera foto queda como principal salvo que se pida explícitamente otra cosa.
    const isPrimary = dto.isPrimary ?? count === 0;
    return this.prisma.$transaction(async (tx) => {
      if (isPrimary) {
        await tx.spacePhoto.updateMany({ where: { spaceId }, data: { isPrimary: false } });
      }
      return tx.spacePhoto.create({
        data: { spaceId, url: dto.url, isPrimary, sortOrder: count },
      });
    });
  }

  async removeSpacePhoto(userId: string, spaceId: string, photoId: string) {
    await this.requireOwnSpace(userId, spaceId);
    const photo = await this.prisma.spacePhoto.findUnique({ where: { id: photoId } });
    if (!photo || photo.spaceId !== spaceId) {
      throw new NotFoundException('Foto no encontrada');
    }
    await this.prisma.spacePhoto.delete({ where: { id: photoId } });
    // Si borramos la principal, promovemos la siguiente para no quedarnos sin portada.
    if (photo.isPrimary) {
      const next = await this.prisma.spacePhoto.findFirst({
        where: { spaceId },
        orderBy: { sortOrder: 'asc' },
      });
      if (next) {
        await this.prisma.spacePhoto.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
    }
    return { deleted: true };
  }

  // ------------------------------------------------- disponibilidad espacio

  async setWeeklyAvailability(userId: string, spaceId: string, dto: SetWeeklyAvailabilityDto) {
    const space = await this.requireOwnSpace(userId, spaceId);
    assertNoOverlappingSlots(dto.slots, space.name);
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
