import { useEffect, useRef } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { TILES, TILES_ATTRIBUTION, loadLeaflet } from "./leaflet";
import { spreadOverlapping } from "./spread";
import type { MapMarkerData } from "./map-view";

export type { MapMarkerData };

/**
 * Mapa para la versión web.
 *
 * Metro elige este archivo sobre `map-view.tsx` cuando la plataforma es web. Hace falta
 * porque `react-native-maps` envuelve Apple Maps y Google Maps nativos: en el navegador no
 * hay nada que envolver.
 *
 * Decisiones que hacen que se lea:
 * - Mapa base gris claro (CARTO Positron). El único color de la pantalla son los pines.
 * - El encuadre se calcula de los pines, no de un zoom fijo: siempre entran todos.
 * - Los pines que caen encima se abren en abanico, si no el de arriba tapa a los de abajo y
 *   parece que hubiera menos lugares de los que hay.
 */
export function SpacesMap({
  markers,
  userLocation,
  radiusKm = 10,
  onMarkerPress,
  className,
}: {
  markers: MapMarkerData[];
  userLocation?: { lat: number; lng: number };
  radiusKm?: number;
  onMarkerPress?: (id: string) => void;
  className?: string;
}) {
  const hostRef = useRef<View>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const fittedRef = useRef(false);
  const onPressRef = useRef(onMarkerPress);
  onPressRef.current = onMarkerPress;

  const center = userLocation ?? (markers[0] ? { lat: markers[0].lat, lng: markers[0].lng } : null);
  // Serializa los pines para no repintar en cada render del padre.
  const signature = markers.map((m) => `${m.id}:${m.label}:${m.selected ? 1 : 0}`).join("|");

  useEffect(() => {
    if (!center) return;
    let cancelled = false;

    void loadLeaflet().then((L: any) => {
      if (cancelled) return;
      // En react-native-web una `View` es un div, así que el ref sirve de contenedor.
      const node = hostRef.current as unknown as HTMLElement | null;
      if (!node) return;

      if (!mapRef.current) {
        mapRef.current = L.map(node, {
          zoomControl: true,
          attributionControl: true,
          // Zoom con la rueda y con el pad: obligar a usar los botones + / - hace que el
          // mapa se sienta trabado. La app no scrollea detrás del mapa (ocupa su propio
          // panel), así que no hay conflicto con el scroll de la página.
          scrollWheelZoom: true,
          // Un solo dedo arrastra el mapa; el pellizco hace zoom.
          touchZoom: true,
        }).setView([center.lat, center.lng], 13);
        L.tileLayer(TILES, { maxZoom: 20, attribution: TILES_ATTRIBUTION }).addTo(mapRef.current);
      }

      layerRef.current?.remove();
      layerRef.current = L.layerGroup().addTo(mapRef.current);

      if (userLocation) {
        L.circleMarker([userLocation.lat, userLocation.lng], {
          radius: 6,
          color: "#FFFFFF",
          weight: 2.5,
          fillColor: colors.primary,
          fillOpacity: 1,
        })
          .addTo(layerRef.current)
          .bindTooltip("Estás acá", { direction: "top", offset: [0, -8] });
      }

      for (const m of spreadOverlapping(markers)) {
        const on = !!m.selected;
        const icon = L.divIcon({
          className: "",
          html: `<div style="
            background:${on ? colors.primary : "#FFFFFF"};
            color:${on ? "#FFFFFF" : colors.foreground};
            border:1.5px solid ${on ? colors.primary : colors.border};
            border-radius:999px;padding:4px 10px;
            font:700 12px/1 system-ui,-apple-system,'Segoe UI',sans-serif;
            white-space:nowrap;box-shadow:0 2px 8px rgba(42,40,54,.18);
            transform:translate(-50%,-50%)
          ">${m.label}</div>`,
          iconSize: [0, 0],
        });
        L.marker([m.lat, m.lng], { icon, zIndexOffset: on ? 1000 : 0 })
          .addTo(layerRef.current)
          .on("click", () => onPressRef.current?.(m.id));
      }

      // Encuadre automático la primera vez que hay pines: que se vean todos sin tocar nada.
      if (!fittedRef.current && markers.length > 0) {
        const points = markers.map((m) => [m.lat, m.lng] as [number, number]);
        if (userLocation) points.push([userLocation.lat, userLocation.lng]);
        mapRef.current.fitBounds(L.latLngBounds(points).pad(0.18), { maxZoom: 15 });
        fittedRef.current = true;
      }
    });

    return () => {
      cancelled = true;
    };
  }, [center?.lat, center?.lng, signature, radiusKm]);

  // Un cambio de radio es una búsqueda nueva: vuelve a encuadrar.
  useEffect(() => {
    fittedRef.current = false;
  }, [radiusKm]);

  // Destruye la instancia sólo al desmontar; recrearla en cada render parpadea.
  useEffect(
    () => () => {
      mapRef.current?.remove();
      mapRef.current = null;
    },
    [],
  );

  if (!center) {
    return (
      <View className={cn("flex-1 items-center justify-center bg-muted", className)}>
        <Text variant="label" muted>
          Sin ubicación para mostrar el mapa
        </Text>
      </View>
    );
  }

  return <View ref={hostRef} className={cn("flex-1", className)} style={{ minHeight: 320 }} />;
}
