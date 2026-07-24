import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { createHmac, randomBytes } from 'node:crypto';
import { parseDurationMs } from '../common/util/duration.util';

export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
  role: UserRole; // activeRole
  tv: number; // tokenVersion — invalida tokens viejos en reset/suspensión
}

/**
 * Emisión y hashing de tokens.
 *  - Access token: JWT firmado (corto, HS256). Lo verifica la estrategia jwt-access.
 *  - Refresh / verificación / reset: valores OPACOS de alta entropía. En DB se guarda SOLO
 *    su HMAC-SHA256 (keyed por AUTH_TOKEN_PEPPER), nunca el valor. El HMAC ata el hash a este
 *    deployment: un leak de la DB no permite verificar/correlacionar tokens offline.
 */
@Injectable()
export class AuthTokensService {
  private readonly pepper: string;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    this.pepper = this.config.get<string>('authTokenPepper') as string;
  }

  generateOpaqueToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /** HMAC-SHA256 determinístico (keyed) para guardar/buscar el hash del token. */
  hashToken(token: string): string {
    return createHmac('sha256', this.pepper).update(token).digest('hex');
  }

  signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync(payload);
  }

  accessTtlSeconds(): number {
    return Math.floor(parseDurationMs(this.config.get<string>('jwt.accessTtl') ?? '15m') / 1000);
  }

  refreshExpiresAt(now: Date = new Date()): Date {
    const ms = parseDurationMs(this.config.get<string>('jwt.refreshTtl') ?? '30d');
    return new Date(now.getTime() + ms);
  }

  shortLivedExpiresAt(minutes: number, now: Date = new Date()): Date {
    return new Date(now.getTime() + minutes * 60_000);
  }
}
