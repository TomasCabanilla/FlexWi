import { Global, Module } from '@nestjs/common';
import { FcmPushProvider } from './adapters/fcm/fcm-push.provider';
import { StubEmailProvider } from './adapters/stub/stub-email.provider';
import { StubSmsProvider } from './adapters/stub/stub-sms.provider';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { EMAIL_PROVIDER } from './ports/email.port';
import { PUSH_PROVIDER } from './ports/push.port';
import { SMS_PROVIDER } from './ports/sms.port';

/**
 * Puertos de notificación. Push=FCM (CLAUDE.md §2). Email/SMS quedan como stubs hasta
 * elegir proveedor. El resto del sistema inyecta los tokens / NotificationsService, nunca
 * un SDK concreto. Global: cualquier módulo puede inyectar NotificationsService.
 */
@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: PUSH_PROVIDER, useClass: FcmPushProvider },
    { provide: EMAIL_PROVIDER, useClass: StubEmailProvider },
    { provide: SMS_PROVIDER, useClass: StubSmsProvider },
  ],
  exports: [NotificationsService, PUSH_PROVIDER, EMAIL_PROVIDER, SMS_PROVIDER],
})
export class NotificationsModule {}
