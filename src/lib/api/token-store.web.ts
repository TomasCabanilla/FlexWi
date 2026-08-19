/**
 * Tokens en el navegador.
 *
 * Metro elige este archivo sobre `token-store.ts` cuando la plataforma es web (extensión
 * `.web.ts`). Hace falta porque `expo-secure-store` se apoya en el Keychain de iOS y el
 * Keystore de Android: en web tira `UnavailabilityError` y la sesión no sobreviviría a un
 * refresh de la página.
 *
 * El contrato es idéntico al de la versión nativa —lecturas síncronas, escrituras
 * best-effort— así que ni el interceptor de axios ni el contexto de sesión cambian.
 */
const ACCESS_KEY = "flexwi.accessToken";
const REFRESH_KEY = "flexwi.refreshToken";

let accessToken: string | null = null;
let refreshToken: string | null = null;
let hydrated = false;

/** `localStorage` no existe durante el render en servidor ni en modo incógnito estricto. */
function safeStorage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export const tokenStore = {
  async hydrate(): Promise<void> {
    if (hydrated) return;
    const storage = safeStorage();
    accessToken = storage?.getItem(ACCESS_KEY) ?? null;
    refreshToken = storage?.getItem(REFRESH_KEY) ?? null;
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
    const storage = safeStorage();
    try {
      storage?.setItem(ACCESS_KEY, newAccess);
      storage?.setItem(REFRESH_KEY, newRefresh);
    } catch {
      // Sin cuota o storage bloqueado: la sesión igual sirve en memoria.
    }
  },

  clear(): void {
    accessToken = null;
    refreshToken = null;
    const storage = safeStorage();
    try {
      storage?.removeItem(ACCESS_KEY);
      storage?.removeItem(REFRESH_KEY);
    } catch {
      // best-effort
    }
  },
};

type LogoutListener = () => void;
const listeners = new Set<LogoutListener>();

export function onLogout(listener: LogoutListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function broadcastLogout(): void {
  for (const listener of listeners) listener();
}
