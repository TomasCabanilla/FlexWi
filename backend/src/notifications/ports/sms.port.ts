/**
 * Puerto de SMS. Proveedor SIN DEFINIR (decisión de negocio pendiente, CLAUDE.md §10):
 * Twilio / etc., o fuera del MVP. Hasta entonces el adaptador es un stub que loguea.
 */
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsMessage {
  to: string;
  body: string;
}

export interface SmsPort {
  send(message: SmsMessage): Promise<void>;
}
