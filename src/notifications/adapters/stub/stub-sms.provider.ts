import { Injectable, Logger } from '@nestjs/common';
import { SmsMessage, SmsPort } from '../../ports/sms.port';

/** Stub de SMS hasta elegir proveedor (Twilio/etc.) o confirmar fuera del MVP. */
@Injectable()
export class StubSmsProvider implements SmsPort {
  private readonly logger = new Logger(StubSmsProvider.name);

  async send(message: SmsMessage): Promise<void> {
    this.logger.debug(`[stub] sms a ${message.to} — elegir proveedor o descartar del MVP`);
  }
}
