import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DocStatus, OwnerProfile, Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { KycService } from '../storage/kyc.service';
import {
  CreateOwnerProfileDto,
  OwnerRequestUploadDto,
  UpdateOwnerProfileDto,
} from './dto/owner.dto';

/** Perfil de dueño + KYC. Autorización a nivel objeto: cada dueño gestiona lo suyo. */
@Injectable()
export class OwnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kyc: KycService,
    private readonly audit: AuditService,
  ) {}

  async createMyProfile(userId: string, dto: CreateOwnerProfileDto) {
    const existing = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (existing) {
      throw new ConflictException('Ya tenés un perfil de dueño');
    }
    try {
      return await this.prisma.ownerProfile.create({
        data: { userId, businessName: dto.businessName, cuit: dto.cuit },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese CUIT ya está registrado');
      }
      throw e;
    }
  }

  async getMyProfile(userId: string) {
    return this.requireProfile(userId);
  }

  async updateMyProfile(userId: string, dto: UpdateOwnerProfileDto) {
    const profile = await this.requireProfile(userId);
    try {
      return await this.prisma.ownerProfile.update({
        where: { id: profile.id },
        data: { businessName: dto.businessName, cuit: dto.cuit },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese CUIT ya está registrado');
      }
      throw e;
    }
  }

  // ---- KYC ----

  async requestDocumentUpload(userId: string, dto: OwnerRequestUploadDto) {
    const profile = await this.requireProfile(userId);
    const { fileKey, upload } = await this.kyc.requestUpload('owner', dto.contentType);
    const doc = await this.prisma.ownerDocument.create({
      data: { ownerId: profile.id, documentType: dto.documentType, fileKey },
    });
    return {
      document: { id: doc.id, documentType: doc.documentType, status: doc.status },
      upload,
    };
  }

  async listMyDocuments(userId: string) {
    const profile = await this.requireProfile(userId);
    const docs = await this.prisma.ownerDocument.findMany({
      where: { ownerId: profile.id },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(
      docs.map(async (d) => ({
        id: d.id,
        documentType: d.documentType,
        status: d.status,
        reviewedAt: d.reviewedAt,
        downloadUrl: await this.kyc.signedDownload(d.fileKey),
      })),
    );
  }

  // ---- admin ----

  async adminListDocuments(status?: DocStatus) {
    const docs = await this.prisma.ownerDocument.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(
      docs.map(async (d) => ({
        id: d.id,
        ownerId: d.ownerId,
        documentType: d.documentType,
        status: d.status,
        downloadUrl: await this.kyc.signedDownload(d.fileKey),
      })),
    );
  }

  async adminReviewDocument(adminUserId: string, documentId: string, status: DocStatus) {
    const doc = await this.prisma.ownerDocument.findUnique({ where: { id: documentId } });
    if (!doc) {
      throw new NotFoundException('Documento no encontrado');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ownerDocument.update({
        where: { id: documentId },
        data: { status, reviewedAt: new Date() },
      });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'KYC_OWNER_DOCUMENT_REVIEWED',
          entityType: 'OwnerDocument',
          entityId: documentId,
          before: { status: doc.status },
          after: { status },
        },
        tx,
      );
      return { id: updated.id, status: updated.status };
    });
  }

  private async requireProfile(userId: string): Promise<OwnerProfile> {
    const profile = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (!profile) {
      throw new NotFoundException('No tenés perfil de dueño');
    }
    return profile;
  }
}
