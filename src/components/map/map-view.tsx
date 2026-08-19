"use client";

import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import { cn } from "@/lib/utils";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  /** Texto dentro del pin: precio, rating, lo que distinga la opción de un vistazo. */
  label: string;
  selected?: boolean;
}

/** Pin tipo Airbnb: pastilla con dato + puntita. Se agranda y se invierte al seleccionar. */
function pillIcon(label: string, selected: boolean): L.DivIcon {
  const bg = selected ? "var(--primary)" : "var(--card)";
  const fg = selected ? "var(--primary-foreground)" : "var(--foreground)";
  const ring = selected ? "var(--primary)" : "var(--border)";
  return L.divIcon({
    className: "flexwi-marker",
    html: `
      <div style="
        display:inline-flex;align-items:center;gap:4px;
        background:${bg};color:${fg};
        border:1px solid ${ring};
        border-radius:999px;
        padding:5px 10px;
        font-size:12px;font-weight:650;
        letter-spacing:-0.01em;
        white-space:nowrap;
        box-shadow:0 2px 6px oklch(0.2 0.02 280 / .18);
        transform:translate(-50%,-100%);
        transition:transform .12s ease;
      ">${label}</div>
      <div style="
        position:absolute;left:0;top:0;
        width:0;height:0;
        border-left:5px solid transparent;
        border-right:5px solid transparent;
        border-top:6px solid ${selected ? "var(--primary)" : "var(--card)"};
        transform:translate(-50%,-1px);
      "></div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/** Encuadra el mapa a todos los pines cada vez que cambia el conjunto de resultados. */
function FitBounds({ markers, userLocation }: { markers: MapMarker[]; userLocation?: { lat: number; lng: number } }) {
  const map = useMap();
  const key = useMemo(
    () => markers.map((m) => m.id).join(",") + (userLocation ? `|${userLocation.lat},${userLocation.lng}` : ""),
    [markers, userLocation],
  );

  useEffect(() => {
    const points: [number, number][] = markers.map((m) => [m.lat, m.lng]);
    if (userLocation) points.push([userLocation.lat, userLocation.lng]);
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14, { animate: true });
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 15, animate: true });
    // key resume el contenido: evita re-encuadrar en cada render del padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);

  return null;
}

/** Centra el mapa en el pin seleccionado sin cambiar el zoom (al tocar una card de la lista). */
function PanToSelected({ markers }: { markers: MapMarker[] }) {
  const map = useMap();
  const selected = markers.find((m) => m.selected);
  useEffect(() => {
    if (selected) map.panTo([selected.lat, selected.lng], { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, map]);
  return null;
}

/**
 * Leaflet calcula el tamaño del contenedor una sola vez al montar. Si el mapa nace oculto
 * (toggle lista/mapa en mobile) o el panel cambia de ancho, queda con el tamaño viejo y solo
 * pinta un tile. Un ResizeObserver + invalidateSize lo mantiene sincronizado.
 */
function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const sync = () => map.invalidateSize({ animate: false });
    const observer = new ResizeObserver(sync);
    observer.observe(container);
    // Primer frame tras montar: el layout todavía puede estar acomodándose.
    const raf = requestAnimationFrame(sync);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [map]);
  return null;
}

function userDotIcon(): L.DivIcon {
  return L.divIcon({
    className: "flexwi-marker",
    html: `
      <div style="transform:translate(-50%,-50%);position:relative;">
        <div style="
          width:34px;height:34px;border-radius:999px;
          background:oklch(0.47 0.2 277 / .18);
          position:absolute;left:-9px;top:-9px;
        "></div>
        <div style="
          width:16px;height:16px;border-radius:999px;
          background:var(--primary);
          border:3px solid var(--card);
          box-shadow:0 1px 4px oklch(0.2 0.02 280 / .3);
        "></div>
      </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export function MapView({
  markers,
  userLocation,
  onMarkerClick,
  className,
}: {
  markers: MapMarker[];
  userLocation?: { lat: number; lng: number };
  onMarkerClick?: (id: string) => void;
  className?: string;
}) {
  const center: [number, number] = userLocation
    ? [userLocation.lat, userLocation.lng]
    : markers.length > 0
      ? [markers[0].lat, markers[0].lng]
      : [-31.4201, -64.1888]; // fallback: Plaza San Martín, Córdoba (donde vive la data)

  return (
    <MapContainer
      center={center}
      zoom={13}
      scrollWheelZoom
      className={cn("h-full w-full", className)}
      // El zoom control por defecto choca con el header sticky en mobile.
      zoomControl={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
      />
      {userLocation ? <Marker position={[userLocation.lat, userLocation.lng]} icon={userDotIcon()} /> : null}
      {markers.map((m) => (
        <Marker
          key={m.id}
          position={[m.lat, m.lng]}
          icon={pillIcon(m.label, !!m.selected)}
          zIndexOffset={m.selected ? 1000 : 0}
          eventHandlers={{ click: () => onMarkerClick?.(m.id) }}
        />
      ))}
      <InvalidateOnResize />
      <FitBounds markers={markers} userLocation={userLocation} />
      <PanToSelected markers={markers} />
    </MapContainer>
  );
}
