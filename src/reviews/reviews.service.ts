import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientProfile, Prisma, ProfessionalProfile } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewDto, ListReviewsQueryDto, ReplyReviewDto } from './dto/review.dto';

const PAGE_DEFAULT = 20;
const PAGE_MAX = 50;

/**
 * Reseñas post-turno (Paso 7). Una reseña por turno COMPLETED (unique en DB), del cliente
 * dueño del turno. Al crearla se recalcula el agregado del profesional (averageRating/
 * totalReviews) DENTRO de la misma transacción. El profesional puede responder una vez.
 * Favoritos cliente→profesional (idempotentes).
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------- reseñas

  async create(userId: string, appointmentId: string, dto: CreateReviewDto) {
    const client = await this.requireClient(userId);
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, clientId: true, professionalId: true, status: true },
    });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }
    if (appt.clientId !== client.id) {
      throw new ForbiddenException('No es tu turno');
    }
    if (appt.status !== 'COMPLETED') {
      throw new BadRequestException('Solo se puede reseñar un turno completado');
    }
    const existing = await this.prisma.review.findUnique({
      where: { appointmentId },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Ese turno ya tiene una reseña');
    }

    let review;
    try {
      review = await this.prisma.$transaction(async (tx) => {
        // Lock de fila del profesional: serializa el recálculo del rating ante reseñas
        // concurrentes para el mismo pro (evita agregados desactualizados por READ COMMITTED).
        await tx.$executeRaw`SELECT id FROM "ProfessionalProfile" WHERE id = ${appt.professionalId} FOR UPDATE`;
        const created = await tx.review.create({
          data: {
            appointmentId,
            clientId: client.id,
            professionalId: appt.professionalId,
            rating: dto.rating,
            comment: dto.comment,
            isPublic: dto.isPublic ?? true,
          },
        });
        await this.recomputeProfessionalRating(tx, appt.professionalId);
        await this.audit.log(
          {
            actorUserId: userId,
            action: 'REVIEW_CREATED',
            entityType: 'Review',
            entityId: created.id,
            after: { appointmentId, rating: dto.rating },
          },
          tx,
        );
        return created;
      });
    } catch (e) {
      // Carrera contra el unique de appointmentId: otra reseña entró primero.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese turno ya tiene una reseña');
      }
      throw e;
    }

    // Post-commit, best-effort: avisar al profesional.
    const proUserId = await this.proUserId(appt.professionalId);
    if (proUserId) {
      await this.notifications.notify({
        userId: proUserId,
        type: 'REVIEW',
        title: 'Nueva reseña',
        body: `Recibiste una reseña de ${dto.rating}★.`,
        relatedEntity: 'Review',
        relatedId: review.id,
      });
    }
    return review;
  }

  /** El profesional reseñado responde su reseña (una sola; re-responder pisa). */
  async reply(userId: string, reviewId: string, dto: ReplyReviewDto) {
    const pro = await this.requireProfessional(userId);
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      select: { id: true, professionalId: true, clientId: true },
    });
    if (!review) {
      throw new NotFoundException('Reseña no encontrada');
    }
    if (review.professionalId !== pro.id) {
      throw new ForbiddenException('Esa reseña no es de tu perfil');
    }
    const updated = await this.prisma.review.update({
      where: { id: reviewId },
      data: { reply: dto.reply },
    });
    await this.audit.log({
      actorUserId: userId,
      action: 'REVIEW_REPLIED',
      entityType: 'Review',
      entityId: reviewId,
    });
    const clientUserId = await this.clientUserId(review.clientId);
    if (clientUserId) {
      await this.notifications.notify({
        userId: clientUserId,
        type: 'REVIEW',
        title: 'El profesional respondió tu reseña',
        body: 'Tocá para ver la respuesta.',
        relatedEntity: 'Review',
        relatedId: reviewId,
      });
    }
    return updated;
  }

  /** Listado PÚBLICO de reseñas de un profesional (solo isPublic). Expone nombre de pila. */
  async listPublicForProfessional(slug: string, query: ListReviewsQueryDto) {
    const pro = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      select: { id: true, averageRating: true, totalReviews: true },
    });
    if (!pro) {
      throw new NotFoundException('Profesional no encontrado');
    }
    const take = Math.min(Math.max(query.limit ?? PAGE_DEFAULT, 1), PAGE_MAX);
    const rows = await this.prisma.review.findMany({
      where: { professionalId: pro.id, isPublic: true },
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        rating: true,
        comment: true,
        reply: true,
        createdAt: true,
        client: { select: { user: { select: { firstName: true } } } },
      },
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      summary: { averageRating: pro.averageRating, totalReviews: pro.totalReviews },
      items: page.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        reply: r.reply,
        createdAt: r.createdAt,
        clientFirstName: r.client.user.firstName,
      })),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  /** Reseñas que escribió el cliente autenticado. */
  async listMine(userId: string) {
    const client = await this.requireClient(userId);
    return this.prisma.review.findMany({
      where: { clientId: client.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  // ------------------------------------------------------------- favoritos

  async addFavorite(userId: string, slug: string) {
    const client = await this.requireClient(userId);
    const pro = await this.proBySlug(slug);
    await this.prisma.clientFavorite.upsert({
      where: { clientId_professionalId: { clientId: client.id, professionalId: pro.id } },
      create: { clientId: client.id, professionalId: pro.id },
      update: {},
    });
    return { professionalId: pro.id, favorited: true };
  }

  async removeFavorite(userId: string, slug: string) {
    const client = await this.requireClient(userId);
    const pro = await this.proBySlug(slug);
    await this.prisma.clientFavorite.deleteMany({
      where: { clientId: client.id, professionalId: pro.id },
    });
    return { professionalId: pro.id, favorited: false };
  }

  async listFavorites(userId: string) {
    const client = await this.requireClient(userId);
    const favorites = await this.prisma.clientFavorite.findMany({
      where: { clientId: client.id },
      orderBy: { createdAt: 'desc' },
      select: {
        createdAt: true,
        professional: {
          select: {
            publicSlug: true,
            averageRating: true,
            totalReviews: true,
            isVerified: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    return favorites.map((f) => ({
      slug: f.professional.publicSlug,
      displayName: `${f.professional.user.firstName} ${f.professional.user.lastName}`,
      averageRating: f.professional.averageRating,
      totalReviews: f.professional.totalReviews,
      isVerified: f.professional.isVerified,
      favoritedAt: f.createdAt,
    }));
  }

  // ------------------------------------------------------------- internals

  /** Recalcula averageRating/totalReviews del profesional desde cero (dentro de la tx). */
  private async recomputeProfessionalRating(
    tx: Prisma.TransactionClient,
    professionalId: string,
  ): Promise<void> {
    const agg = await tx.review.aggregate({
      where: { professionalId },
      _avg: { rating: true },
      _count: { _all: true },
    });
    await tx.professionalProfile.update({
      where: { id: professionalId },
      data: {
        averageRating: (agg._avg.rating ?? 0).toFixed(2),
        totalReviews: agg._count._all,
      },
    });
  }

  private async requireClient(userId: string): Promise<ClientProfile> {
    const client = await this.prisma.clientProfile.findUnique({ where: { userId } });
    if (!client) {
      throw new ForbiddenException('No tenés perfil de cliente');
    }
    return client;
  }

  private async requireProfessional(userId: string): Promise<ProfessionalProfile> {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }

  private async proBySlug(slug: string): Promise<{ id: string }> {
    const pro = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      select: { id: true },
    });
    if (!pro) {
      throw new NotFoundException('Profesional no encontrado');
    }
    return pro;
  }

  private async clientUserId(clientProfileId: string): Promise<string | null> {
    const c = await this.prisma.clientProfile.findUnique({
      where: { id: clientProfileId },
      select: { userId: true },
    });
    return c?.userId ?? null;
  }

  private async proUserId(professionalProfileId: string): Promise<string | null> {
    const p = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { userId: true },
    });
    return p?.userId ?? null;
  }
}
