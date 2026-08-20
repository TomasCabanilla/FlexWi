import { Linking, Platform } from "react-native";

/**
 * Abre la app de mapas del sistema con la dirección hacia un punto.
 *
 * Cada plataforma tiene su esquema: iOS entiende `maps://`, Android `geo:` (que deja al
 * usuario elegir entre las apps que tenga), y en el navegador se cae a Google Maps web.
 * Se manda también la etiqueta para que el pin diga el nombre del local y no las
 * coordenadas.
 */
export async function openDirections(
  lat: number | string,
  lng: number | string,
  label?: string,
): Promise<void> {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return;

  const name = encodeURIComponent(label ?? "Destino");
  const web = `https://www.google.com/maps/dir/?api=1&destination=${la},${ln}`;

  const url =
    Platform.OS === "ios"
      ? `maps://?daddr=${la},${ln}&q=${name}`
      : Platform.OS === "android"
        ? `geo:${la},${ln}?q=${la},${ln}(${name})`
        : web;

  try {
    const canOpen = await Linking.canOpenURL(url);
    await Linking.openURL(canOpen ? url : web);
  } catch {
    // Si el esquema nativo no está disponible, la web siempre abre.
    await Linking.openURL(web).catch(() => undefined);
  }
}
