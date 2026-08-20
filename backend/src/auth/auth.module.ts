import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthMailService } from './auth-mail.service';
import { AuthService } from './auth.service';
import { AuthTokensService } from './auth-tokens.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { PasswordService } from './password.service';
import { AuthSessionRepository } from './repositories/auth-session.repository';
import { AuthTokenRepository } from './repositories/auth-token.repository';
import { UserRepository } from './repositories/user.repository';
import { JwtAccessStrategy } from './strategies/jwt-access.strategy';

/**
 * Paso 1 — Auth & Users. Registra los guards GLOBALES (JWT + roles): toda ruta exige
 * access token salvo @Public, y @Roles exige rol aprobado en DB.
 */
@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwt.accessSecret'),
        signOptions: {
          expiresIn: config.get<string>('jwt.accessTtl') ?? '15m',
          algorithm: 'HS256',
          issuer: config.get<string>('jwt.issuer'),
          audience: config.get<string>('jwt.audience'),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    AuthTokensService,
    AuthMailService,
    UserRepository,
    AuthSessionRepository,
    AuthTokenRepository,
    JwtAccessStrategy,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [UserRepository, PasswordService],
})
export class AuthModule {}
