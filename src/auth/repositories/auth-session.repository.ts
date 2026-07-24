import { ConflictException, Injectable } from '@nestjs/common';
import { AuthSession } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateSessionInput {
  userId: string;
  refreshTokenHash: string;
  familyId: string;
  expiresAt: Date;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthSessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateSessionInput): Promise<AuthSession> {
    return this.prisma.authSession.create({ data: input });
  }

  findByRefreshHash(refreshTokenHash: string): Promise<AuthSession | null> {
    return this.prisma.authSession.findUnique({ where: { refreshTokenHash } });
  }

  async revokeById(id: string): Promise<void> {
    await this.prisma.authSession.update({ where: { id }, data: { revokedAt: new Date() } });
  }

  /** Revoca toda la cadena de rotación (al detectar reuse de un refresh ya rotado). */
  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Rotación atómica: revoca la sesión vieja (sólo si seguía activa) y crea la nueva en la
   * MISMA familia, dentro de una transacción. Si la vieja ya estaba revocada (doble rotación
   * concurrente o reuse), lanza Conflict y el caller lo trata como refresh inválido.
   */
  rotate(oldSessionId: string, input: CreateSessionInput): Promise<AuthSession> {
    return this.prisma.$transaction(async (tx) => {
      const revoked = await tx.authSession.updateMany({
        where: { id: oldSessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) {
        throw new ConflictException('Sesión ya rotada');
      }
      return tx.authSession.create({ data: input });
    });
  }
}
