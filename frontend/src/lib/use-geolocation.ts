"use client";

import { useCallback, useEffect, useState } from "react";

export interface Coords {
  lat: number;
  lng: number;
}

export type GeoStatus = "idle" | "locating" | "ready" | "denied";

/**
 * Centro por defecto cuando el navegador no da la ubicación (permiso denegado, sin GPS o
 * navegador headless). Plaza San Martín, Córdoba Capital — donde vive la data de la demo.
 */
const FALLBACK: Coords = { lat: -31.4201, lng: -64.1888 };

/**
 * Ubicación del usuario para las búsquedas por cercanía. Si el navegador la niega (o el
 * dispositivo no tiene GPS) devolvemos un centro por defecto y marcamos `denied`, para que la
 * pantalla siga siendo usable en vez de quedar vacía.
 */
export function useGeolocation(autoRequest = true) {
  const [status, setStatus] = useState<GeoStatus>("idle");
  const [coords, setCoords] = useState<Coords>(FALLBACK);

  const request = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("denied");
      return;
    }
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setStatus("ready");
      },
      () => setStatus("denied"),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60_000 },
    );
  }, []);

  useEffect(() => {
    if (autoRequest) request();
  }, [autoRequest, request]);

  return { status, coords, request, isFallback: status !== "ready" };
}
