import { Injectable, Logger } from '@nestjs/common';
import { EmailMessage, EmailPort } from '../../ports/email.port';

/**
 * Stub de email hasta elegir proveedor (SendGrid/SES/Resend). Loguea, no envía.
 *
 * Mantiene un "outbox" en memoria (acotado) SOLO fuera de producción, para que los tests
 * e2e puedan verificar el contenido de los emails (tokens de verificación/reset) sin que el
 * backend devuelva tokens en respuestas HTTP. En producción no acumula nada.
 */
@Injectable()
export class StubEmailProvider implements EmailPort {
  private readonly logger = new Logger(StubEmailProvider.name);
  private readonly outbox: EmailMessage[] = [];
  private readonly captureEnabled = process.env.NODE_ENV !== 'production';
  private static readonly MAX = 50;

  async send(message: EmailMessage): Promise<void> {
    this.logger.debug(`[stub] email a ${message.to}: "${message.subject}" — elegir proveedor`);
    if (this.captureEnabled) {
      this.outbox.push(message);
      if (this.outbox.length > StubEmailProvider.MAX) {
        this.outbox.shift();
      }
    }
  }

  /** Solo para tests. Devuelve los mensajes enviados (no-producción). */
  getOutbox(): readonly EmailMessage[] {
    return this.outbox;
  }

  findLastTo(to: string): EmailMessage | undefined {
    for (let i = this.outbox.length - 1; i >= 0; i -= 1) {
      if (this.outbox[i].to === to) return this.outbox[i];
    }
    return undefined;
  }
}
