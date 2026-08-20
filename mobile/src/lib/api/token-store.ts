import * as SecureStore from "expo-secure-store";

/**
 * Tokens en el almacenamiento seguro del sistema (Keychain en iOS, Keystore en Android).
 *
 * SecureStore es asíncrono, pero el interceptor de axios necesita leer el token de forma
 * síncrona en cada request. Por eso mantenemos una caché en memoria que se hidrata una vez
 * al arrancar la app: las lecturas son sincrónicas y las escrituras van a disco en segundo
 * plano. Es el mismo contrato que tenía la versión web con localStorage.
 */
const ACCESS_KEY = "flexwi.accessToken";
const REFRESH_KEY = "flexwi.refreshToken";

let accessToken: string | null = null;
let refreshToken: string | null = null;
let hydrated = false;

export const tokenStore = {
  /** Carga los tokens del disco. Llamar una vez antes de montar la navegación. */
  async hydrate(): Promise<void> {
    if (hydrated) return;
    try {
      const [a, r] = await Promise.all([
        SecureStore.getItemAsync(ACCESS_KEY),
        SecureStore.getItemAsync(REFRESH_KEY),
      ]);
      accessToken = a;
      refreshToken = r;
    } catch {
      // Dispositivo sin almacenamiento seguro disponible: seguimos sin sesión persistida.
      accessToken = null;
      refreshToken = null;
    }
    hydrated = true;
  },

  getAccessToken(): string | null {
    return accessToken;
  },
  getRefreshToken(): string | null {
    return refreshToken;
  },

  setTokens(newAccess: string, newRefresh: string): void {
    accessToken = newAccess;
    refreshToken = newRefresh;
    // Persistencia best-effort: si el Keychain falla, la sesión igual sirve en memoria.
    void SecureStore.setItemAsync(ACCESS_KEY, newAccess).catch(() => undefined);
    void SecureStore.setItemAsync(REFRESH_KEY, newRefresh).catch(() => undefined);
  },

  clear(): void {
    accessToken = null;
    refreshToken = null;
    void SecureStore.deleteItemAsync(ACCESS_KEY).catch(() => undefined);
    void SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
  },
};

/**
 * Aviso de sesión caída. En web era un CustomEvent sobre `window`; en React Native no hay
 * DOM, así que usamos un registro de suscriptores mínimo.
 */
type LogoutListener = () => void;
const listeners = new Set<LogoutListener>();

export function onLogout(listener: LogoutListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function broadcastLogout(): void {
  for (const listener of listeners) listener();
}
