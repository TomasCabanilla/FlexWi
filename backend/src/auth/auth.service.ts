import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, User, UserStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthMailService } from './auth-mail.service';
import { AuthTokensService } from './auth-tokens.service';
import {
  LoginDto,
  LogoutDto,
  RefreshDto,
  RegisterDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { PasswordService } from './password.service';
import { AuthSessionRepository } from './repositories/auth-session.repository';
import { AuthTokenRepository } from './repositories/auth-token.repository';
import { UserRepository } from './repositories/user.repository';

export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: PublicUser;
}

export interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  activeRole: string;
  emailVerified: boolean;
  status: UserStatus;
}

const EMAIL_VERIFY_TTL_MIN = 60 * 24; // 24h
const PASSWORD_RESET_TTL_MIN = 60; // 1h
// Anti-fuerza-bruta por cuenta: tras N fallos, lock con backoff exponencial acotado.
const LOGIN_MAX_FAILED = 5;
const LOGIN_LOCK_BASE_MIN = 1;
const LOGIN_LOCK_MAX_MIN = 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: AuthSessionRepository,
    private readonly authTokens: AuthTokenRepository,
    private readonly tokens: AuthTokensService,
    private readonly passwords: PasswordService,
    private readonly mail: AuthMailService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- registro

  /** Anti-enumeración: responde igual exista o no el email; mismo costo argon2 en ambos caminos. */
  async register(dto: RegisterDto): Promise<void> {
    const existing = await this.users.findByEmail(dto.email);
    if (existing) {
      await this.passwords.dummyVerify(dto.password); // equipara timing con el alta real
      await this.mail.sendExistingAccountNotice(dto.email);
      return;
    }

    const passwordHash = await this.passwords.hash(dto.password);
    let user: User;
    try {
      user = await this.users.createWithClientRole({
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        dni: dto.dni,
      });
    } catch (e) {
      // Colisión de unique (email/dni en carrera): respuesta genérica, sin filtrar qué campo.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return;
      }
      throw e;
    }

    const token = this.tokens.generateOpaqueToken();
    await this.authTokens.createVerification({
      userId: user.id,
      tokenHash: this.tokens.hashToken(token),
      expiresAt: this.tokens.shortLivedExpiresAt(EMAIL_VERIFY_TTL_MIN),
    });
    await this.mail.sendVerification(user.email, token);
    await this.audit.log({
      actorUserId: user.id,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
    });
  }

  // ------------------------------------------------------------------- login

  async login(dto: LoginDto, ctx: RequestContext): Promise<TokenPair> {
    const user = await this.users.findByEmail(dto.email);

    // No existe: trabajo argon2 señuelo (timing) → error genérico.
    if (!user || !user.passwordHash) {
      await this.passwords.dummyVerify(dto.password);
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // Cuenta bloqueada por fuerza bruta: señuelo + error genérico (no revela el lock).
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.passwords.dummyVerify(dto.password);
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const ok = await this.passwords.verify(user.passwordHash, dto.password);
    if (!ok) {
      const failed = await this.users.incrementFailedLogin(user.id);
      if (failed >= LOGIN_MAX_FAILED) {
        const backoffMin = Math.min(
          LOGIN_LOCK_BASE_MIN * 2 ** (failed - LOGIN_MAX_FAILED),
          LOGIN_LOCK_MAX_MIN,
        );
        await this.users.lockUntil(user.id, new Date(Date.now() + backoffMin * 60_000));
      }
      throw new UnauthorizedException('Credenciales inválidas');
    }

    this.assertUsable(user);
    return this.issueSession(user, ctx, randomUUID());
  }

  // ----------------------------------------------------------------- refresh

  async refresh(dto: RefreshDto, ctx: RequestContext): Promise<TokenPair> {
    const hash = this.tokens.hashToken(dto.refreshToken);
    const session = await this.sessions.findByRefreshHash(hash);

    if (!session) {
      throw new UnauthorizedException('Refresh inválido');
    }
    if (session.revokedAt) {
      // Reuse de un refresh ya rotado → robo: revocar toda la familia.
      await this.sessions.revokeFamily(session.familyId);
      throw new UnauthorizedException('Refresh inválido');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh expirado');
    }

    const user = await this.users.findById(session.userId);
    if (!user) {
      throw new UnauthorizedException('Refresh inválido');
    }
    this.assertUsable(user);

    const newRefresh = this.tokens.generateOpaqueToken();
    try {
      await this.sessions.rotate(session.id, {
        userId: user.id,
        refreshTokenHash: this.tokens.hashToken(newRefresh),
        familyId: session.familyId,
        expiresAt: this.tokens.refreshExpiresAt(),
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
    } catch (e) {
      if (e instanceof ConflictException) {
        await this.sessions.revokeFamily(session.familyId);
        throw new UnauthorizedException('Refresh inválido');
      }
      throw e;
    }

    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.activeRole,
      tv: user.tokenVersion,
    });
    return {
      accessToken,
      refreshToken: newRefresh,
      tokenType: 'Bearer',
      expiresIn: this.tokens.accessTtlSeconds(),
      user: this.toPublicUser(user),
    };
  }

  // ------------------------------------------------------------------ logout

  async logout(dto: LogoutDto): Promise<void> {
    const hash = this.tokens.hashToken(dto.refreshToken);
    const session = await this.sessions.findByRefreshHash(hash);
    if (session && !session.revokedAt) {
      if (dto.allDevices) {
        await this.sessions.revokeAllForUser(session.userId);
      } else {
        await this.sessions.revokeById(session.id);
      }
    }
    // Idempotente: siempre 204, no revela si el token existía.
  }

  // ----------------------------------------------------- verificación email

  async verifyEmail(dto: VerifyEmailDto): Promise<void> {
    const vt = await this.authTokens.findVerification(this.tokens.hashToken(dto.token));
    if (!vt || vt.usedAt || vt.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Token inválido o expirado');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.authTokens.markVerificationUsed(vt.id, tx);
      await this.users.markEmailVerified(vt.userId, tx);
      await this.audit.log(
        {
          actorUserId: vt.userId,
          action: 'EMAIL_VERIFIED',
          entityType: 'User',
          entityId: vt.userId,
        },
        tx,
      );
    });
  }

  // --------------------------------------------------------- reset password

  /** Siempre 200 genérico (anti-enumeración). */
  async requestPasswordReset(dto: RequestPasswordResetDto): Promise<void> {
    const user = await this.users.findByEmail(dto.email);
    if (!user) {
      return;
    }
    const token = this.tokens.generateOpaqueToken();
    await this.authTokens.createPasswordReset({
      userId: user.id,
      tokenHash: this.tokens.hashToken(token),
      expiresAt: this.tokens.shortLivedExpiresAt(PASSWORD_RESET_TTL_MIN),
    });
    await this.mail.sendPasswordReset(user.email, token);
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const prt = await this.authTokens.findPasswordReset(this.tokens.hashToken(dto.token));
    if (!prt || prt.usedAt || prt.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Token inválido o expirado');
    }
    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await this.authTokens.markPasswordResetUsed(prt.id, tx);
      await this.authTokens.revokeAllPasswordResetTokensForUser(prt.userId, tx);
      await this.users.updatePassword(prt.userId, passwordHash, tx);
      // Invalida los access JWT vigentes (no esperar a que venzan).
      await this.users.bumpTokenVersion(prt.userId, tx);
      await this.audit.log(
        {
          actorUserId: prt.userId,
          action: 'PASSWORD_RESET',
          entityType: 'User',
          entityId: prt.userId,
        },
        tx,
      );
    });
    // Invalida todos los refresh: un atacante con un refresh viejo queda afuera.
    await this.sessions.revokeAllForUser(prt.userId);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return this.toPublicUser(user);
  }

  // ------------------------------------------------------------- internals

  private async issueSession(
    user: User,
    ctx: RequestContext,
    familyId: string,
  ): Promise<TokenPair> {
    const refreshToken = this.tokens.generateOpaqueToken();
    await this.sessions.create({
      userId: user.id,
      refreshTokenHash: this.tokens.hashToken(refreshToken),
      familyId,
      expiresAt: this.tokens.refreshExpiresAt(),
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.activeRole,
      tv: user.tokenVersion,
    });
    await this.users.onSuccessfulLogin(user.id);
    await this.audit.log({
      actorUserId: user.id,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
    });
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.tokens.accessTtlSeconds(),
      user: this.toPublicUser(user),
    };
  }

  private assertUsable(user: User): void {
    if (user.status === 'SUSPENDED' || user.status === 'DELETED') {
      throw new ForbiddenException('Cuenta no disponible');
    }
  }

  private toPublicUser(user: User): PublicUser {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      activeRole: user.activeRole,
      emailVerified: user.emailVerifiedAt !== null,
      status: user.status,
    };
  }
}
