"use client";

import { useEffect, useState } from "react";

/**
 * Media query reactiva. La usamos para decidir si el mapa se monta o no: montarlo dentro de un
 * contenedor `display:none` hace que Leaflet lo mida en 0×0 y pinte un solo tile.
 * Arranca en `false` para que el HTML del server y el del cliente coincidan (sin hydration mismatch).
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(query);
    setMatches(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}

/** Coincide con el breakpoint `lg` de Tailwind. */
export function useIsDesktop(): boolean {
  return useMediaQuery("(min-width: 1024px)");
}
