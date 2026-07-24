import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthTokensService } from './auth-tokens.service';

describe('AuthTokensService', () => {
  const jwt = { signAsync: async () => 'signed.jwt.token' } as unknown as JwtService;
  const config = {
    get: (k: string) =>
      k === 'jwt.accessTtl'
        ? '15m'
        : k === 'jwt.refreshTtl'
          ? '30d'
          : k === 'authTokenPepper'
            ? 'test-pepper-minimum-32-characters-padding'
            : undefined,
  } as unknown as ConfigService;
  const svc = new AuthTokensService(jwt, config);

  it('hashToken (HMAC) es determinístico (64 hex)', () => {
    expect(svc.hashToken('token')).toBe(svc.hashToken('token'));
    expect(svc.hashToken('token')).toHaveLength(64);
  });

  it('tokens opacos son únicos y de alta entropía', () => {
    const a = svc.generateOpaqueToken();
    const b = svc.generateOpaqueToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43); // 32 bytes en base64url
  });

  it('accessTtlSeconds parsea 15m → 900', () => {
    expect(svc.accessTtlSeconds()).toBe(900);
  });

  it('refreshExpiresAt suma 30d', () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    const exp = svc.refreshExpiresAt(now);
    expect(exp.getTime() - now.getTime()).toBe(30 * 86_400_000);
  });
});
