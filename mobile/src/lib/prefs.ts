import * as SecureStore from "expo-secure-store";

/**
 * Preferencias no sensibles que sobreviven al cierre de la app.
 *
 * Hoy sólo guarda el último email usado, para que volver a entrar sea escribir la contraseña
 * y nada más. La contraseña NUNCA se guarda acá: de eso se encarga el llavero del sistema o
 * el gestor del navegador, vía los `autoComplete` de los campos.
 */
const EMAIL_KEY = "flexwi.lastEmail";

export const prefs = {
  async getLastEmail(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(EMAIL_KEY);
    } catch {
      return null;
    }
  },
  setLastEmail(email: string | null): void {
    if (email) void SecureStore.setItemAsync(EMAIL_KEY, email).catch(() => undefined);
    else void SecureStore.deleteItemAsync(EMAIL_KEY).catch(() => undefined);
  },
};
