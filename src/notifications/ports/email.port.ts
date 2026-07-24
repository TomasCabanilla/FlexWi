/**
 * Puerto de email. Proveedor SIN DEFINIR (decisión de negocio pendiente, CLAUDE.md §10):
 * SendGrid / SES / Resend. Hasta entonces el adaptador es un stub que loguea.
 */
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
}

export interface EmailPort {
  send(message: EmailMessage): Promise<void>;
}
