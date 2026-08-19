/**
 * Versión web de las preferencias. Mismo contrato que la nativa; cambia el almacén porque
 * `expo-secure-store` no existe en el navegador.
 */
const EMAIL_KEY = "flexwi.lastEmail";

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const prefs = {
  async getLastEmail(): Promise<string | null> {
    return storage()?.getItem(EMAIL_KEY) ?? null;
  },
  setLastEmail(email: string | null): void {
    try {
      if (email) storage()?.setItem(EMAIL_KEY, email);
      else storage()?.removeItem(EMAIL_KEY);
    } catch {
      // sin cuota: no es crítico
    }
  },
};
