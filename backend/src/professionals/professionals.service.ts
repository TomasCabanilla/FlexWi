import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocStatus, ProfessionalProfile, ProfValidationStatus } from '@prisma/client';
import { DateTime } from 'luxon';
import { randomBytes, randomUUID } from 'node:crypto';
import { SpaceBookingRepository } from '../booking/repositories/space-booking.repository';
import { AuditService } from '../common/audit/audit.service';
import { haversineKm } from '../common/util/haversine';
import { slugify } from '../common/util/slug.util';
import { PrismaService } from '../prisma/prisma.service';
import { KycService } from '../storage/kyc.service';
import {
  CreateProfessionalProfileDto,
  CreateServiceDto,
  DiscoverProfessionalsQueryDto,
  RequestUploadDto,
  SetProAvailabilityDto,
  UpdateProfessionalProfileDto,
  UpdateServiceDto,
} from './dto/professional.dto';

const DISCOVER_DEFAULT_LIMIT = 60;
const DISCOVER_MAX_LIMIT = 100;
const DISCOVER_DEFAULT_RADIUS_KM = 25;
/** Tope de candidatos leídos de DB antes de filtrar por radio (anti-DoS, igual que availability). */
const DISCOVER_CANDIDATE_CAP = 300;
/** Cuántos bloques alquilados se mandan por profesional en el listado: la tarjeta muestra pocos. */
const DISCOVER_STATIONS_PER_PRO = 3;

/** Los turnos arrancan cada 15 min: la grilla del selector del cliente. */
const SLOT_STEP_MIN = 15;
/** Zona del negocio. Hoy el MVP opera en Argentina; los venues ya guardan su propia tz. */
const BUSINESS_TZ = 'America/Argentina/Buenos_Aires';

const hhmmToMin = (v: string): number => {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
};

/** Rechaza franjas invertidas o superpuestas dentro del mismo día. */
function assertNoOverlap(slots: { dayOfWeek: number; startTime: string; endTime: string }[]): void {
  const byDay = new Map<number, { from: number; to: number }[]>();
  for (const s of slots) {
    const from = hhmmToMin(s.startTime);
    const to = hhmmToMin(s.endTime);
    if (to <= from) {
      throw new BadRequestException(`El horario ${s.startTime}–${s.endTime} termina antes de empezar`);
    }
    const day = byDay.get(s.dayOfWeek) ?? [];
    if (day.some((r) => from < r.to && to > r.from)) {
      throw new BadRequestException('Tenés dos franjas superpuestas el mismo día');
    }
    day.push({ from, to });
    byDay.set(s.dayOfWeek, day);
  }
}

/** Un bloque alquilado: el local donde el profesional va a estar y en qué franja. */
export interface Station {
  venueId: string;
  venueName: string;
  address: string;
  city: string | null;
  lat: number;
  lng: number;
  spaceId: string;
  spaceName: string;
  startDatetime: string;
  endDatetime: string;
  inProgress: boolean;
}

@Injectable()
export class ProfessionalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kyc: KycService,
    private readonly audit: AuditService,
    private readonly spaceBookings: SpaceBookingRepository,
  ) {}

  /**
   * Dónde va a estar trabajando cada profesional y cuándo.
   *
   * Un alquiler no es sólo un gasto del profesional: es la respuesta a "¿dónde me atienden?".
   * Mientras vivía únicamente en `SpaceBooking`, el dueño veía el bloque reservado y el
   * cliente no se enteraba de nada. Se agrupa por profesional y se devuelve ordenado por
   * fecha, así el primero de la lista es el bloque en curso o el más próximo.
   */
  private async loadStations(professionalIds: string[]): Promise<Map<string, Station[]>> {
    const byPro = new Map<string, Station[]>();
    if (professionalIds.length === 0) {
      return byPro;
    }

    const bookings = await this.spaceBookings.findActiveStations(professionalIds);
    for (const b of bookings) {
      const venue = b.space.venue;
      // Sin coordenadas no se puede ubicar en el mapa ni calcular distancia: no sirve mostrarlo.
      if (venue.lat === null || venue.lng === null) {
        continue;
      }
      const list = byPro.get(b.professionalId) ?? [];
      list.push({
        venueId: venue.id,
        venueName: venue.name,
        address: venue.address,
        city: venue.city,
        lat: Number(venue.lat),
        lng: Number(venue.lng),
        spaceId: b.spaceId,
        spaceName: b.space.name,
        startDatetime: b.startDatetime.toISOString(),
        endDatetime: b.endDatetime.toISOString(),
        inProgress: b.status === 'IN_PROGRESS',
      });
      byPro.set(b.professionalId, list);
    }
    return byPro;
  }

  // ----------------------------------------------------------- perfil (mío)

  async createMyProfile(userId: string, dto: CreateProfessionalProfileDto) {
    const existing = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (existing) {
      throw new ConflictException('Ya tenés un perfil profesional');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const slug = dto.slug
      ? await this.ensureSlugFree(dto.slug)
      : await this.generateUniqueSlug(dto.displayName ?? `${user.firstName}-${user.lastName}`);

    return this.prisma.professionalProfile.create({
      data: {
        userId,
        publicSlug: slug,
        bio: dto.bio,
        baseLatitude: dto.baseLatitude,
        baseLongitude: dto.baseLongitude,
        serviceRadiusKm: dto.serviceRadiusKm,
      },
    });
  }

  async getMyProfile(userId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      include: { categories: { include: { category: true } } },
    });
    if (!profile) {
      throw new NotFoundException('No tenés perfil profesional');
    }
    return profile;
  }

  async updateMyProfile(userId: string, dto: UpdateProfessionalProfileDto) {
    const profile = await this.requireProfile(userId);
    const slug =
      dto.slug && dto.slug !== profile.publicSlug ? await this.ensureSlugFree(dto.slug) : undefined;
    return this.prisma.professionalProfile.update({
      where: { id: profile.id },
      data: {
        publicSlug: slug,
        bio: dto.bio,
        baseLatitude: dto.baseLatitude,
        baseLongitude: dto.baseLongitude,
        serviceRadiusKm: dto.serviceRadiusKm,
      },
    });
  }

  // --------------------------------------------------------- perfil público

  /** Vista pública: NO expone userId, geo base, ni PII de contacto. */
  /**
   * Descubrimiento público de profesionales (mapa + lista del cliente). Devuelve solo perfiles
   * con al menos un servicio activo y una ubicación conocida para poder plotearlos; si se manda
   * lat/lng, filtra por radio y ordena por cercanía (Haversine, MVP geo — CLAUDE.md §9).
   * Ubicación mostrada, por orden de preferencia: el local que el profesional ALQUILÓ para
   * trabajar (bloque en curso o el próximo), su local por defecto, o la base que declaró.
   */
  async discover(query: DiscoverProfessionalsQueryDto) {
    const take = Math.min(query.limit ?? DISCOVER_DEFAULT_LIMIT, DISCOVER_MAX_LIMIT);
    const hasGeo = query.lat !== undefined && query.lng !== undefined;
    const radiusKm = query.radiusKm ?? DISCOVER_DEFAULT_RADIUS_KM;

    // La búsqueda se resuelve aparte, con SQL crudo, porque Prisma no sabe comparar sin
    // tildes: "barberia" tiene que encontrar "Barbería". `flexwi_unaccent` normaliza los dos
    // lados. Cubre las cuatro formas en que alguien nombra lo que busca — el profesional, el
    // rubro, el servicio o cómo se describe en su bio — y devuelve sólo los IDs, así el
    // findMany de abajo (con sus includes y su orden) queda intacto.
    const matchedIds = query.q ? await this.searchProfessionalIds(query.q) : null;
    if (matchedIds && matchedIds.length === 0) {
      return [];
    }

    const profiles = await this.prisma.professionalProfile.findMany({
      where: {
        // Solo perfiles utilizables: con servicios publicados y usuario activo.
        user: { status: 'ACTIVE' },
        services: { some: { isActive: true } },
        ...(query.categoryId ? { categories: { some: { categoryId: query.categoryId } } } : {}),
        ...(matchedIds ? { id: { in: matchedIds } } : {}),
      },
      include: {
        user: { select: { firstName: true, lastName: true } },
        defaultVenue: { select: { name: true, address: true, city: true, lat: true, lng: true } },
        categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
        services: {
          where: { isActive: true },
          select: { id: true, name: true, durationMin: true, price: true, isPopular: true },
          orderBy: { price: 'asc' },
        },
        portfolio: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
      },
      take: DISCOVER_CANDIDATE_CAP,
    });

    // Dónde está trabajando cada uno. Se pide para todos los candidatos de una sola vez:
    // hacerlo dentro del bucle sería una consulta por profesional.
    const stationsByPro = await this.loadStations(profiles.map((p) => p.id));

    const results = [];
    for (const p of profiles) {
      const stations = stationsByPro.get(p.id) ?? [];
      // El bloque en curso manda sobre el próximo: si está atendiendo ahora, ahí es dónde ir.
      const current = stations.find((s) => s.inProgress) ?? stations[0] ?? null;

      // Punto en el mapa, por orden de qué tan real es la dirección:
      // 1) el local que ALQUILÓ (ahí va a estar de verdad), 2) su local por defecto,
      // 3) la base que declaró. Sin esto un profesional sin local fijo aparecía en un punto
      // genérico y el cliente no tenía forma de saber dónde lo iban a atender.
      const point = current
        ? {
            lat: current.lat,
            lng: current.lng,
            label: `${current.venueName} — ${current.address}`,
            city: current.city,
          }
        : p.defaultVenue && p.defaultVenue.lat !== null
          ? {
              lat: Number(p.defaultVenue.lat),
              lng: Number(p.defaultVenue.lng),
              label: `${p.defaultVenue.name} — ${p.defaultVenue.address}`,
              city: p.defaultVenue.city,
            }
          : p.baseLatitude !== null && p.baseLongitude !== null
            ? {
                lat: Number(p.baseLatitude),
                lng: Number(p.baseLongitude),
                label: null,
                city: null,
              }
            : null;
      if (!point) {
        continue; // sin ubicación no se puede plotear ni rankear
      }

      let distanceKm: number | null = null;
      if (hasGeo) {
        distanceKm = haversineKm(query.lat as number, query.lng as number, point.lat, point.lng);
        if (distanceKm > radiusKm) {
          continue;
        }
      }

      results.push({
        id: p.id,
        slug: p.publicSlug,
        displayName: `${p.user.firstName} ${p.user.lastName}`,
        bio: p.bio,
        avatarUrl: p.avatarUrl,
        // La primera foto del portfolio hace de portada en la tarjeta de búsqueda.
        coverUrl: p.portfolio[0]?.url ?? null,
        isVerified: p.isVerified,
        averageRating: p.averageRating,
        totalReviews: p.totalReviews,
        categories: p.categories.map((c) => c.category),
        servicesCount: p.services.length,
        priceFrom: p.services.length > 0 ? p.services[0].price : null,
        topServices: p.services.slice(0, 3),
        distanceKm,
        location: point,
        // Dónde y cuándo se lo puede ir a ver. `stationNow` es el atajo para la tarjeta:
        // "atendiendo ahora en X" pesa distinto que "el jueves en X".
        stations: stations.slice(0, DISCOVER_STATIONS_PER_PRO),
        stationNow: current?.inProgress ? current : null,
      });
    }

    if (hasGeo) {
      results.sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number));
    } else {
      // Sin ubicación: mejor calificados primero (y los verificados por delante a igual rating).
      results.sort((a, b) => {
        const rating = Number(b.averageRating) - Number(a.averageRating);
        if (rating !== 0) return rating;
        return Number(b.isVerified) - Number(a.isVerified);
      });
    }
    return results.slice(0, take);
  }

  async getPublicBySlug(slug: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      include: {
        user: { select: { firstName: true, lastName: true } },
        categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
        services: {
          where: { isActive: true },
          select: { id: true, name: true, durationMin: true, price: true, isPopular: true },
        },
        portfolio: {
          orderBy: { sortOrder: 'asc' },
          select: { id: true, url: true, caption: true },
        },
      },
    });
    if (!profile) {
      throw new NotFoundException('Profesional no encontrado');
    }

    // Dónde atiende: es la información que faltaba para que el cliente supiera a qué
    // dirección ir. Antes el alquiler sólo lo veía el dueño del local.
    const stations = (await this.loadStations([profile.id])).get(profile.id) ?? [];

    return {
      id: profile.id,
      slug: profile.publicSlug,
      displayName: `${profile.user.firstName} ${profile.user.lastName}`,
      bio: profile.bio,
      avatarUrl: profile.avatarUrl,
      isVerified: profile.isVerified,
      averageRating: profile.averageRating,
      totalReviews: profile.totalReviews,
      categories: profile.categories.map((c) => c.category),
      services: profile.services,
      portfolio: profile.portfolio,
      stations,
      stationNow: stations.find((s) => s.inProgress) ?? null,
    };
  }

  // --------------------------------------------------- horario de atención

  async getMyAvailability(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.professionalAvailability.findMany({
      where: { professionalId: profile.id },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  /** Reemplazo total de la semana: llega el estado final, no altas y bajas sueltas. */
  async setMyAvailability(userId: string, dto: SetProAvailabilityDto) {
    const profile = await this.requireProfile(userId);
    assertNoOverlap(dto.slots);
    await this.prisma.$transaction([
      this.prisma.professionalAvailability.deleteMany({ where: { professionalId: profile.id } }),
      this.prisma.professionalAvailability.createMany({
        data: dto.slots.map((s) => ({
          professionalId: profile.id,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          isAvailable: true,
        })),
      }),
    ]);
    return this.getMyAvailability(userId);
  }

  /**
   * Horarios en los que este profesional puede tomar un turno de `durationMin` ese día.
   *
   * Es lo que consume el selector del cliente: en vez de un `datetime-local` libre (que
   * dejaba pedir turno a las 00:02) sólo se ofrecen inicios que entran completos dentro de
   * una franja de atención y no pisan un turno ya tomado.
   *
   * Devuelve instantes UTC ya resueltos, así el cliente no tiene que reconstruir zonas.
   */
  async availableSlots(slug: string, date: string, durationMin: number) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Profesional no encontrado');
    }

    // Interpretamos el día en la zona del negocio, no en la del servidor.
    const dayStart = DateTime.fromISO(date, { zone: BUSINESS_TZ }).startOf('day');
    if (!dayStart.isValid) {
      throw new BadRequestException('Fecha inválida');
    }
    const dayEnd = dayStart.endOf('day');

    const franjas = await this.prisma.professionalAvailability.findMany({
      where: { professionalId: profile.id, dayOfWeek: dayStart.weekday % 7, isAvailable: true },
      orderBy: { startTime: 'asc' },
    });
    if (franjas.length === 0) return { date, slots: [] as string[] };

    // Todo lo que ya ocupa la agenda: los estados que la constraint EXCLUDE protege más
    // los REQUESTED, que todavía no están firmes pero ya fueron pedidos por otro cliente.
    const ocupados = await this.prisma.appointment.findMany({
      where: {
        professionalId: profile.id,
        status: { in: ['REQUESTED', 'LOCATION_PROPOSED', 'CONFIRMED', 'IN_PROGRESS'] },
        startDatetime: { lt: dayEnd.toJSDate() },
        endDatetime: { gt: dayStart.toJSDate() },
      },
      select: { startDatetime: true, endDatetime: true },
    });

    const now = DateTime.now().setZone(BUSINESS_TZ);
    const slots: string[] = [];

    for (const f of franjas) {
      const [oh, om] = f.startTime.split(':').map(Number);
      const [ch, cm] = f.endTime.split(':').map(Number);
      const abre = dayStart.set({ hour: oh, minute: om });
      const cierra = dayStart.set({ hour: ch, minute: cm });

      for (let t = abre; t.plus({ minutes: durationMin }) <= cierra; t = t.plus({ minutes: SLOT_STEP_MIN })) {
        if (t <= now) continue; // nunca ofrecer un horario ya pasado
        const fin = t.plus({ minutes: durationMin });
        const pisa = ocupados.some(
          (o) => t.toJSDate() < o.endDatetime && fin.toJSDate() > o.startDatetime,
        );
        if (!pisa) slots.push(t.toUTC().toISO() as string);
      }
    }

    return { date, slots };
  }

  // ------------------------------------------------------------- servicios

  async addService(userId: string, dto: CreateServiceDto) {
    const profile = await this.requireProfile(userId);
    await this.assertCategoryIfPresent(dto.categoryId);
    return this.prisma.professionalService.create({
      data: {
        professionalId: profile.id,
        name: dto.name,
        durationMin: dto.durationMin,
        price: dto.price,
        categoryId: dto.categoryId,
        isPopular: dto.isPopular ?? false,
      },
    });
  }

  async listMyServices(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.professionalService.findMany({
      where: { professionalId: profile.id },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateService(userId: string, serviceId: string, dto: UpdateServiceDto) {
    const profile = await this.requireProfile(userId);
    await this.requireOwnService(profile.id, serviceId);
    await this.assertCategoryIfPresent(dto.categoryId);
    return this.prisma.professionalService.update({
      where: { id: serviceId },
      data: {
        name: dto.name,
        durationMin: dto.durationMin,
        price: dto.price,
        categoryId: dto.categoryId,
        isPopular: dto.isPopular,
        isActive: dto.isActive,
      },
    });
  }

  /** Baja lógica del servicio (isActive=false) para no romper historial de turnos. */
  async removeService(userId: string, serviceId: string) {
    const profile = await this.requireProfile(userId);
    await this.requireOwnService(profile.id, serviceId);
    await this.prisma.professionalService.update({
      where: { id: serviceId },
      data: { isActive: false },
    });
  }

  async listPublicServices(slug: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Profesional no encontrado');
    }
    return this.prisma.professionalService.findMany({
      where: { professionalId: profile.id, isActive: true },
      select: { id: true, name: true, durationMin: true, price: true, isPopular: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  // ------------------------------------------------------------ categorías

  async linkCategory(userId: string, categoryId: string) {
    const profile = await this.requireProfile(userId);
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category || !category.isActive) {
      throw new NotFoundException('Categoría no encontrada');
    }
    await this.prisma.professionalCategory.upsert({
      where: { professionalId_categoryId: { professionalId: profile.id, categoryId } },
      create: { professionalId: profile.id, categoryId },
      update: {},
    });
    return { professionalId: profile.id, categoryId };
  }

  async unlinkCategory(userId: string, categoryId: string) {
    const profile = await this.requireProfile(userId);
    await this.prisma.professionalCategory.deleteMany({
      where: { professionalId: profile.id, categoryId },
    });
  }

  // -------------------------------------------------------------- KYC docs

  async requestDocumentUpload(userId: string, dto: RequestUploadDto) {
    const profile = await this.requireProfile(userId);
    const { fileKey, upload } = await this.kyc.requestUpload('professional', dto.contentType);
    const doc = await this.prisma.professionalDocument.create({
      data: { professionalId: profile.id, documentType: dto.documentType, fileKey },
    });
    return {
      document: { id: doc.id, documentType: doc.documentType, status: doc.status },
      // El cliente hace POST multipart a upload.url con upload.fields + el archivo.
      upload,
    };
  }

  async listMyDocuments(userId: string) {
    const profile = await this.requireProfile(userId);
    const docs = await this.prisma.professionalDocument.findMany({
      where: { professionalId: profile.id },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(
      docs.map(async (d) => ({
        id: d.id,
        documentType: d.documentType,
        status: d.status,
        reviewedAt: d.reviewedAt,
        downloadUrl: await this.kyc.signedDownload(d.fileKey), // URL firmada de corta duración
      })),
    );
  }

  // ------------------------------------------------------------ admin (KYC)

  async adminListDocuments(status?: DocStatus) {
    const docs = await this.prisma.professionalDocument.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(
      docs.map(async (d) => ({
        id: d.id,
        professionalId: d.professionalId,
        documentType: d.documentType,
        status: d.status,
        downloadUrl: await this.kyc.signedDownload(d.fileKey),
      })),
    );
  }

  async adminReviewDocument(adminUserId: string, documentId: string, status: DocStatus) {
    const doc = await this.prisma.professionalDocument.findUnique({ where: { id: documentId } });
    if (!doc) {
      throw new NotFoundException('Documento no encontrado');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.professionalDocument.update({
        where: { id: documentId },
        data: { status, reviewedAt: new Date() },
      });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'KYC_DOCUMENT_REVIEWED',
          entityType: 'ProfessionalDocument',
          entityId: documentId,
          before: { status: doc.status },
          after: { status },
        },
        tx,
      );
      return { id: updated.id, status: updated.status };
    });
  }

  async adminSetValidation(adminUserId: string, profileId: string, status: ProfValidationStatus) {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: profileId } });
    if (!profile) {
      throw new NotFoundException('Perfil no encontrado');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.professionalProfile.update({
        where: { id: profileId },
        data: { validationStatus: status, isVerified: status === ProfValidationStatus.VERIFIED },
      });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'PROFESSIONAL_VALIDATION_SET',
          entityType: 'ProfessionalProfile',
          entityId: profileId,
          before: { validationStatus: profile.validationStatus },
          after: { validationStatus: status },
        },
        tx,
      );
      return {
        id: updated.id,
        validationStatus: updated.validationStatus,
        isVerified: updated.isVerified,
      };
    });
  }

  // -------------------------------------------------------------- internals

  private async requireProfile(userId: string): Promise<ProfessionalProfile> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!profile) {
      throw new NotFoundException('No tenés perfil profesional');
    }
    return profile;
  }

  private async requireOwnService(profileId: string, serviceId: string): Promise<void> {
    const service = await this.prisma.professionalService.findUnique({
      where: { id: serviceId },
      select: { professionalId: true },
    });
    if (!service) {
      throw new NotFoundException('Servicio no encontrado');
    }
    if (service.professionalId !== profileId) {
      throw new ForbiddenException('Ese servicio no es tuyo');
    }
  }

  private async assertCategoryIfPresent(categoryId?: string): Promise<void> {
    if (!categoryId) {
      return;
    }
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { isActive: true },
    });
    if (!category || !category.isActive) {
      throw new NotFoundException('Categoría no encontrada');
    }
  }

  private async ensureSlugFree(slug: string): Promise<string> {
    const exists = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      select: { id: true },
    });
    if (exists) {
      throw new ConflictException('Ese slug ya está en uso');
    }
    return slug;
  }

  private async generateUniqueSlug(base: string): Promise<string> {
    const root = slugify(base) || 'pro';
    let candidate = root;
    for (let i = 0; i < 6; i += 1) {
      const exists = await this.prisma.professionalProfile.findUnique({
        where: { publicSlug: candidate },
        select: { id: true },
      });
      if (!exists) {
        return candidate;
      }
      candidate = `${root}-${randomBytes(2).toString('hex')}`;
    }
    return `${root}-${randomUUID().slice(0, 8)}`;
  }

  /**
   * IDs de profesionales que matchean el texto libre, ignorando mayúsculas y tildes.
   *
   * Se usa `ILIKE` sobre valores desacentuados en vez del `contains` de Prisma porque el
   * castellano rioplatense se escribe tanto con tilde como sin ella, y una búsqueda que
   * distingue las dos cosas devuelve cero resultados justo cuando el usuario escribió bien.
   */
  private async searchProfessionalIds(term: string): Promise<string[]> {
    const needle = `%${term.trim()}%`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT DISTINCT p.id
      FROM "ProfessionalProfile" p
      JOIN "User" u ON u.id = p."userId"
      LEFT JOIN "ProfessionalService" s ON s."professionalId" = p.id AND s."isActive" = true
      LEFT JOIN "ProfessionalCategory" pc ON pc."professionalId" = p.id
      LEFT JOIN "Category" c ON c.id = pc."categoryId"
      WHERE flexwi_unaccent(u."firstName") ILIKE flexwi_unaccent(${needle})
         OR flexwi_unaccent(u."lastName")  ILIKE flexwi_unaccent(${needle})
         OR flexwi_unaccent(COALESCE(p.bio, '')) ILIKE flexwi_unaccent(${needle})
         OR flexwi_unaccent(COALESCE(s.name, '')) ILIKE flexwi_unaccent(${needle})
         OR flexwi_unaccent(COALESCE(c.name, '')) ILIKE flexwi_unaccent(${needle})
      LIMIT 300
    `;
    return rows.map((r) => r.id);
  }
}
