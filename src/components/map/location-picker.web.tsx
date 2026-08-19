import { LocateFixed } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";
import { TILES, TILES_ATTRIBUTION, loadLeaflet } from "./leaflet";
import type { LatLng } from "./location-picker";

export type { LatLng };
export const DEFAULT_CENTER: LatLng = { lat: -31.4201, lng: -64.1888 };

/**
 * Versión web del selector de punto. Mismo contrato que la nativa: clic (o arrastre del pin)
 * para marcar dónde queda el local, y el GPS como atajo opcional.
 */
export function LocationPicker({
  value,
  onChange,
  height = 220,
}: {
  value: LatLng | null;
  onChange: (v: LatLng) => void;
  height?: number;
}) {
  const { status, coords, request, isFallback } = useGeolocation(false);
  const hostRef = useRef<View>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  // El callback se guarda en un ref para no re-crear el mapa en cada render del padre.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const effective = value ?? (!isFallback ? coords : null);

  useEffect(() => {
    let cancelled = false;

    void loadLeaflet().then((L: any) => {
      if (cancelled) return;
      const node = hostRef.current as unknown as HTMLElement | null;
      if (!node || mapRef.current) return;

      const start = value ?? DEFAULT_CENTER;
      mapRef.current = L.map(node).setView([start.lat, start.lng], 15);
      L.tileLayer(TILES, { maxZoom: 20, attribution: TILES_ATTRIBUTION }).addTo(mapRef.current);

      mapRef.current.on("click", (e: any) => {
        onChangeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
    });

    return () => {
      cancelled = true;
    };
  }, [value]);

  // Pin y encuadre siguen al valor elegido (venga de un clic o del GPS).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !effective) return;
    void loadLeaflet().then((L: any) => {
      if (!mapRef.current) return;
      if (!markerRef.current) {
        markerRef.current = L.marker([effective.lat, effective.lng], { draggable: true }).addTo(
          map,
        );
        markerRef.current.on("dragend", () => {
          const p = markerRef.current.getLatLng();
          onChangeRef.current({ lat: p.lat, lng: p.lng });
        });
      } else {
        markerRef.current.setLatLng([effective.lat, effective.lng]);
      }
      map.setView([effective.lat, effective.lng], map.getZoom() ?? 15);
    });
  }, [effective?.lat, effective?.lng]);

  useEffect(
    () => () => {
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    },
    [],
  );

  return (
    <View className="gap-2">
      <View
        ref={hostRef}
        className="overflow-hidden rounded-2xl border border-border"
        style={{ height }}
      />

      <Button
        variant="outline"
        size="sm"
        loading={status === "locating"}
        onPress={() => void request()}
      >
        <LocateFixed size={15} color={colors.foreground} />
        <Text variant="label" className="font-semibold">
          Estoy en el local
        </Text>
      </Button>

      <Text variant="label" muted>
        {effective
          ? `Punto elegido: ${effective.lat.toFixed(5)}, ${effective.lng.toFixed(5)}`
          : "Hacé clic en el mapa para marcar dónde queda el local."}
      </Text>
    </View>
  );
}
