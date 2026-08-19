// Guarda los tokens en localStorage (persisten entre recargas). No es el patrón más seguro
// posible (un cookie httpOnly sería mejor), pero el backend expone los tokens en el body de
// /auth/login, no en cookies — así que este es el approach directo del lado cliente.
const ACCESS_KEY = "flexwi.accessToken";
const REFRESH_KEY = "flexwi.refreshToken";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export const tokenStore = {
  getAccessToken(): string | null {
    if (!isBrowser()) return null;
    return window.localStorage.getItem(ACCESS_KEY);
  },
  getRefreshToken(): string | null {
    if (!isBrowser()) return null;
    return window.localStorage.getItem(REFRESH_KEY);
  },
  setTokens(accessToken: string, refreshToken: string): void {
    if (!isBrowser()) return;
    window.localStorage.setItem(ACCESS_KEY, accessToken);
    window.localStorage.setItem(REFRESH_KEY, refreshToken);
  },
  clear(): void {
    if (!isBrowser()) return;
    window.localStorage.removeItem(ACCESS_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  },
};

export const AUTH_LOGOUT_EVENT = "flexwi:auth-logout";

export function broadcastLogout(): void {
  if (!isBrowser()) return;
  window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT));
}
