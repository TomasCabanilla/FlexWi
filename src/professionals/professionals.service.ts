import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocStatus, ProfessionalProfile, ProfValidationStatus } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { AuditService } from '../common/audit/audit.service';
import { slugify } from '../common/util/slug.util';
import { PrismaService } from '../prisma/prisma.service';
import { KycService } from '../storage/kyc.service';
import {
  CreateProfessionalProfileDto,
  CreateServiceDto,
  RequestUploadDto,
  UpdateProfessionalProfileDto,
  UpdateServiceDto,
} from './dto/professional.dto';

@Injectable()
export class ProfessionalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kyc: KycService,
    private readonly audit: AuditService,
  ) {}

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
  async getPublicBySlug(slug: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { publicSlug: slug },
      include: {
        user: { select: { firstName: true, lastName: true } },
        categories: { include: { category: { select: { name: true, slug: true } } } },
        services: {
          where: { isActive: true },
          select: { id: true, name: true, durationMin: true, price: true, isPopular: true },
        },
      },
    });
    if (!profile) {
      throw new NotFoundException('Profesional no encontrado');
    }
    return {
      slug: profile.publicSlug,
      displayName: `${profile.user.firstName} ${profile.user.lastName}`,
      bio: profile.bio,
      isVerified: profile.isVerified,
      averageRating: profile.averageRating,
      totalReviews: profile.totalReviews,
      categories: profile.categories.map((c) => c.category),
      services: profile.services,
    };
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
}
