import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';
import { PushMessage, PushPort } from '../../ports/push.port';

/** FCM marca estos códigos cuando el token ya no sirve → hay que desactivarlo. */
const UNREGISTERED_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

const FCM_MULTICAST_LIMIT = 500;

/**
 * Adaptador de push sobre Firebase Cloud Messaging (CLAUDE.md §2).
 *
 * `firebase-admin` se importa arriba (no abre conexiones por sí solo); `initializeApp` se hace
 * de forma **lazy y gateada por credenciales**: si faltan FIREBASE_* (dev/test), el provider
 * queda en modo no-op y loguea, sin romper el boot ni los tests. El fan-out usa
 * `sendEachForMulticast` (tope 500 tokens/llamada) y devuelve los tokens que FCM marcó como
 * no registrados para que NotificationsService los desactive.
 */
@Injectable()
export class FcmPushProvider implements PushPort {
  private readonly logger = new Logger(FcmPushProvider.name);
  private messaging: admin.messaging.Messaging | null = null;
  private initTried = false;

  constructor(private readonly config: ConfigService) {}

  private getMessaging(): admin.messaging.Messaging | null {
    if (this.initTried) {
      return this.messaging;
    }
    this.initTried = true;
    const projectId = this.config.get<string>('firebase.projectId');
    const clientEmail = this.config.get<string>('firebase.clientEmail');
    const privateKey = this.config.get<string>('firebase.privateKey');
    if (!projectId || !clientEmail || !privateKey) {
      this.logger.warn('FCM sin credenciales (FIREBASE_*) — push en modo no-op.');
      return null;
    }
    try {
      const app = admin.apps.length
        ? admin.app()
        : admin.initializeApp({
            credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
          });
      this.messaging = admin.messaging(app);
    } catch (e) {
      this.logger.error(`No se pudo inicializar firebase-admin: ${(e as Error).message}`);
      this.messaging = null;
    }
    return this.messaging;
  }

  async sendToTokens(message: PushMessage): Promise<{ invalidTokens: string[] }> {
    if (!message.tokens.length) {
      return { invalidTokens: [] };
    }
    const messaging = this.getMessaging();
    if (!messaging) {
      this.logger.debug(`[no-op] push "${message.title}" a ${message.tokens.length} token(s)`);
      return { invalidTokens: [] };
    }

    const invalidTokens: string[] = [];
    for (let i = 0; i < message.tokens.length; i += FCM_MULTICAST_LIMIT) {
      const chunk = message.tokens.slice(i, i + FCM_MULTICAST_LIMIT);
      try {
        const res = await messaging.sendEachForMulticast({
          tokens: chunk,
          notification: { title: message.title, body: message.body },
          data: message.data,
        });
        res.responses.forEach((r, idx) => {
          if (!r.success && r.error && UNREGISTERED_CODES.has(r.error.code)) {
            invalidTokens.push(chunk[idx]);
          }
        });
      } catch (e) {
        // Un fallo de transporte no debe propagar (push es best-effort).
        this.logger.error(`FCM multicast falló: ${(e as Error).message}`);
      }
    }
    return { invalidTokens };
  }
}
