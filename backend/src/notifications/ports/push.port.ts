/** Puerto de push (CLAUDE.md §2: FCM). Adaptador: FcmPushProvider. */
export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushMessage {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushPort {
  /** Devuelve los tokens que FCM marcó como no registrados (para desactivar). */
  sendToTokens(message: PushMessage): Promise<{ invalidTokens: string[] }>;
}
