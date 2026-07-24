import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string;
  dni?: string;
}

@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** Crea el usuario con ClientProfile y rol CLIENT auto-aprobado (los clientes no requieren KYC). */
  createWithClientRole(input: CreateUserInput): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        dni: input.dni,
        activeRole: 'CLIENT',
        clientProfile: { create: {} },
        roleAssignments: {
          create: { role: 'CLIENT', status: 'APPROVED', approvedAt: new Date() },
        },
      },
    });
  }

  markEmailVerified(id: string, tx: Prisma.TransactionClient): Promise<User> {
    return tx.user.update({
      where: { id },
      data: { emailVerifiedAt: new Date(), status: 'ACTIVE' },
    });
  }

  updatePassword(id: string, passwordHash: string, tx: Prisma.TransactionClient): Promise<User> {
    return tx.user.update({ where: { id }, data: { passwordHash } });
  }

  /** Invalida todos los access JWT vigentes del usuario (reset/suspensión). */
  bumpTokenVersion(id: string, tx: Prisma.TransactionClient): Promise<User> {
    return tx.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
  }

  /** Login exitoso: resetea el contador anti-fuerza-bruta y registra el acceso. */
  async onSuccessfulLogin(id: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
  }

  /** Login fallido: incrementa el contador y devuelve el nuevo total. */
  async incrementFailedLogin(id: string): Promise<number> {
    const updated = await this.prisma.user.update({
      where: { id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    return updated.failedLoginCount;
  }

  async lockUntil(id: string, until: Date): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { lockedUntil: until } });
  }
}
