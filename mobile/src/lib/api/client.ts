import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { broadcastLogout, tokenStore } from "./token-store";
import type { ApiError, TokenPair } from "./types";

/**
 * En un dispositivo real `localhost` es el propio teléfono, no la PC donde corre el backend:
 * hay que apuntar a la IP de la máquina en la red local (o a la URL desplegada). Se define en
 * `.env` como EXPO_PUBLIC_API_URL; el default sirve sólo para el emulador de Android, que
 * mapea 10.0.2.2 al host.
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000";

export const api = axios.create({
  baseURL: API_URL,
  timeout: 20_000,
});

api.interceptors.request.use((config) => {
  const token = tokenStore.getAccessToken();
  if (token) {
    config.headers.set("Authorization", `Bearer ${token}`);
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = tokenStore.getRefreshToken();
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post<TokenPair>(`${API_URL}/auth/refresh`, { refreshToken });
    tokenStore.setTokens(data.accessToken, data.refreshToken);
    return data.accessToken;
  } catch {
    tokenStore.clear();
    broadcastLogout();
    return null;
  }
}

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    const isAuthEndpoint =
      original?.url?.includes("/auth/refresh") || original?.url?.includes("/auth/login");

    if (status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      refreshPromise ??= refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
      const newToken = await refreshPromise;
      if (newToken) {
        original.headers.set("Authorization", `Bearer ${newToken}`);
        return api.request(original);
      }
    }
    return Promise.reject(error);
  },
);

/** Extrae un mensaje humano de un error de axios contra esta API. */
export function apiErrorMessage(
  error: unknown,
  fallback = "Algo salió mal. Probá de nuevo.",
): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as ApiError | undefined;
    if (data?.message) {
      return Array.isArray(data.message) ? data.message.join(" ") : data.message;
    }
    if (error.code === "ECONNABORTED") return "La solicitud tardó demasiado. Probá de nuevo.";
    if (!error.response) return "No pudimos conectar con el servidor.";
  }
  return fallback;
}
