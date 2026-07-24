import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EMAIL_PROVIDER, EmailPort } from '../notifications/ports/email.port';

/**
 * Composición de emails transaccionales de auth. El token viaja dentro de un link al front
 * (APP_BASE_URL, configurable por entorno); nunca se devuelve en una respuesta HTTP.
 */
@Injectable()
export class AuthMailService {
  private readonly baseUrl: string;

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly email: EmailPort,
    config: ConfigService,
  ) {
    this.baseUrl = (config.get<string>('app.baseUrl') ?? 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );
  }

  async sendVerification(to: string, token: string): Promise<void> {
    const link = `${this.baseUrl}/verify?token=${encodeURIComponent(token)}`;
    await this.email.send({
      to,
      subject: 'Verificá tu email — FlexWi',
      html: `<p>Confirmá tu cuenta:</p><p><a href="${link}">${link}</a></p>`,
    });
  }

  async sendPasswordReset(to: string, token: string): Promise<void> {
    const link = `${this.baseUrl}/reset?token=${encodeURIComponent(token)}`;
    await this.email.send({
      to,
      subject: 'Restablecé tu contraseña — FlexWi',
      html: `<p>Para cambiar tu contraseña:</p><p><a href="${link}">${link}</a></p>`,
    });
  }

  async sendExistingAccountNotice(to: string): Promise<void> {
    await this.email.send({
      to,
      subject: 'Intento de registro — FlexWi',
      html: `<p>Ya tenés una cuenta con este email. Si fuiste vos, iniciá sesión.</p>`,
    });
  }
}
