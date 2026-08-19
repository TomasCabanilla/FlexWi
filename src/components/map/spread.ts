import type { MapMarkerData } from "./map-view";

/**
 * Separa en abanico los pines que caen prácticamente en el mismo punto.
 *
 * Dos profesionales en la misma cuadra —o dos espacios del mismo local— comparten
 * coordenadas casi idénticas, y sus pastillas se tapan: se ve una sola y las otras
 * desaparecen, así que el usuario cree que hay menos opciones de las que hay. Se los abre en
 * un círculo chico (≈25 m) alrededor del punto real; la precisión que se pierde es
 * irrelevante a la escala en que se mira el mapa, y la información que se gana es toda.
 */
const PRECISION = 3; // ~110 m: por debajo de eso, dos pines se pisan visualmente
const RADIUS_DEG = 0.00022; // ~25 m

export function spreadOverlapping(markers: MapMarkerData[]): MapMarkerData[] {
  const groups = new Map<string, MapMarkerData[]>();

  for (const m of markers) {
    const key = `${m.lat.toFixed(PRECISION)},${m.lng.toFixed(PRECISION)}`;
    const list = groups.get(key);
    if (list) list.push(m);
    else groups.set(key, [m]);
  }

  const out: MapMarkerData[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    group.forEach((m, i) => {
      const angle = (2 * Math.PI * i) / group.length;
      out.push({
        ...m,
        lat: m.lat + RADIUS_DEG * Math.sin(angle),
        lng: m.lng + RADIUS_DEG * Math.cos(angle),
      });
    });
  }
  return out;
}
