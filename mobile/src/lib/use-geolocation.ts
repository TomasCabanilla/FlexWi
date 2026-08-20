import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";

export interface Coords {
  lat: number;
  lng: number;
}

export type GeoStatus = "idle" | "locating" | "ready" | "denied";

/**
 * Centro por defecto cuando no hay permiso ni GPS.
 * Plaza San Martín, Córdoba Capital — donde vive la data de la demo.
 */
const FALLBACK: Coords = { lat: -31.4201, lng: -64.1888 };

/**
 * Ubicación del usuario para las búsquedas por cercanía.
 *
 * Misma interfaz que la versión web (status/coords/request/isFallback) para que las pantallas
 * portadas no cambien: adentro usa expo-location en vez de navigator.geolocation. Si el
 * permiso se niega devolvemos el centro por defecto y marcamos `denied`, así la pantalla
 * sigue siendo usable en vez de quedar vacía.
 */
export function useGeolocation(autoRequest = true) {
  const [status, setStatus] = useState<GeoStatus>("idle");
  const [coords, setCoords] = useState<Coords>(FALLBACK);

  const request = useCallback(async () => {
    setStatus("locating");
    try {
      const { status: permission } = await Location.requestForegroundPermissionsAsync();
      if (permission !== "granted") {
        setStatus("denied");
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
      setStatus("ready");
    } catch {
      setStatus("denied");
    }
  }, []);

  useEffect(() => {
    if (autoRequest) void request();
  }, [autoRequest, request]);

  return { status, coords, request, isFallback: status !== "ready" };
}
