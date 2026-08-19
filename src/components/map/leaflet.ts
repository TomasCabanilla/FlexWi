/**
 * Carga de Leaflet desde CDN, compartida por los componentes de mapa de la versión web.
 *
 * Sólo lo importan archivos `.web.tsx`, así que nunca entra al bundle nativo. Se trae de CDN
 * en vez de como dependencia por la misma razón: el bundle principal es el de la app móvil y
 * no tiene por qué cargar un mapa que allá resuelve el sistema operativo.
 */
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

let promise: Promise<any> | null = null;

export function loadLeaflet(): Promise<any> {
  if (promise) return promise;

  promise = new Promise((resolve, reject) => {
    const w = window as unknown as { L?: unknown };
    if (w.L) {
      resolve(w.L);
      return;
    }

    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${LEAFLET_JS}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve((window as any).L));
      existing.addEventListener("error", () => reject(new Error("No se pudo cargar el mapa")));
      return;
    }

    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => resolve((window as any).L);
    script.onerror = () => reject(new Error("No se pudo cargar el mapa"));
    document.head.appendChild(script);
  });

  return promise;
}

/**
 * Teselas del mapa base.
 *
 * Se usa CARTO Positron y no el OSM estándar: el estándar pinta cada parque, cada comercio y
 * cada calle en colores saturados, y encima de eso las pastillas de precio —que son el dato
 * que importa— se pierden. Positron es gris claro y casi sin etiquetas, así que los pines
 * quedan como único elemento con color. Sigue siendo gratis y sin API key.
 */
export const TILES = "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
export const TILES_ATTRIBUTION = "© OpenStreetMap · © CARTO";
