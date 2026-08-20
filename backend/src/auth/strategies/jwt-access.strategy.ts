import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { AccessTokenPayload } from '../auth-tokens.service';
import { UserRepository } from '../repositories/user.repository';

@Injectable()
export class JwtAccessStrategy extends PassportStrategy(Strategy, 'jwt-access') {
  constructor(
    config: ConfigService,
    private readonly users: UserRepository,
  ) {
    const secret = config.get<string>('jwt.accessSecret');
    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET no configurado');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
      // Pinneamos algoritmo + issuer/audience: cierra alg-confusion / "none" y reuse de token.
      algorithms: ['HS256'],
      issuer: config.get<string>('jwt.issuer'),
      audience: config.get<string>('jwt.audience'),
    });
  }

  /**
   * Carga el usuario y valida tokenVersion + estado: un access token cuya tv no coincide
   * (post reset/suspensión) o de una cuenta suspendida/eliminada se rechaza de inmediato,
   * sin esperar a que venza (revocación efectiva de access tokens stateless).
   */
  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub) {
      throw new UnauthorizedException();
    }
    const user = await this.users.findById(payload.sub);
    if (
      !user ||
      user.status === 'SUSPENDED' ||
      user.status === 'DELETED' ||
      user.tokenVersion !== payload.tv
    ) {
      throw new UnauthorizedException();
    }
    return { userId: user.id, email: user.email, activeRole: user.activeRole };
  }
}
