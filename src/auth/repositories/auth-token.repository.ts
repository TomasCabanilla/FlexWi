import { Injectable } from '@nestjs/common';
import { PasswordResetToken, Prisma, VerificationToken } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Tokens de verificación de email y reset de password. En DB solo el hash (sha256). */
@Injectable()
export class AuthTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  createVerification(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<VerificationToken> {
    return this.prisma.verificationToken.create({
      data: {
        userId: input.userId,
        channel: 'EMAIL',
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
  }

  findVerification(tokenHash: string): Promise<VerificationToken | null> {
    return this.prisma.verificationToken.findUnique({ where: { tokenHash } });
  }

  markVerificationUsed(id: string, tx: Prisma.TransactionClient): Promise<VerificationToken> {
    return tx.verificationToken.update({ where: { id }, data: { usedAt: new Date() } });
  }

  createPasswordReset(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<PasswordResetToken> {
    return this.prisma.passwordResetToken.create({
      data: { userId: input.userId, tokenHash: input.tokenHash, expiresAt: input.expiresAt },
    });
  }

  findPasswordReset(tokenHash: string): Promise<PasswordResetToken | null> {
    return this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  }

  markPasswordResetUsed(id: string, tx: Prisma.TransactionClient): Promise<PasswordResetToken> {
    return tx.passwordResetToken.update({ where: { id }, data: { usedAt: new Date() } });
  }

  /** Invalida todos los tokens de reset vigentes del usuario (tras un reset exitoso). */
  async revokeAllPasswordResetTokensForUser(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
  }
}
