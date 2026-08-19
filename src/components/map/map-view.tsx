import MapView, { Marker, PROVIDER_DEFAULT, type Region } from "react-native-maps";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { colors, toastShadow } from "@/lib/theme";
import { spreadOverlapping } from "./spread";

export interface MapMarkerData {
  id: string;
  lat: number;
  lng: number;
  /** Texto de la pastilla: en esta app siempre es el precio por hora. */
  label: string;
  selected?: boolean;
}

/**
 * Mapa con pines de precio.
 *
 * En web era Leaflet con tiles de OSM; acá se usa el mapa nativo (Apple Maps en iOS, Google
 * en Android), que es más fluido y no descarga tiles por HTTP.
 *
 * El pin es una pastilla con el precio y no un chinche: el profesional está comparando
 * plata contra distancia, así que el precio tiene que estar en el mapa y no a un toque de
 * distancia. `selected` invierte los colores para que se vea cuál está mirando en la lista.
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
  const center = userLocation ?? (markers[0] ? { lat: markers[0].lat, lng: markers[0].lng } : null);
  if (!center) {
    return (
      <View className={cn("flex-1 items-center justify-center bg-muted", className)}>
        <Text variant="label" muted>
          Sin ubicación para mostrar el mapa
        </Text>
      </View>
    );
  }

  // Un grado de latitud son ~111 km: con eso el delta del encuadre sale del radio buscado.
  const delta = Math.max(0.02, (radiusKm * 2) / 111);
  const region: Region = {
    latitude: center.lat,
    longitude: center.lng,
    latitudeDelta: delta,
    longitudeDelta: delta,
  };

  return (
    <MapView
      provider={PROVIDER_DEFAULT}
      style={{ flex: 1 }}
      initialRegion={region}
      showsUserLocation={!!userLocation}
      showsMyLocationButton={false}
      toolbarEnabled={false}
    >
      {spreadOverlapping(markers).map((m) => (
        <Marker
          key={m.id}
          coordinate={{ latitude: m.lat, longitude: m.lng }}
          onPress={() => onMarkerPress?.(m.id)}
          tracksViewChanges={false}
          // El pin elegido va arriba de los demás; si no, un vecino lo tapa.
          zIndex={m.selected ? 10 : 1}
        >
          <View
            className={cn(
              "rounded-full border px-2.5 py-1",
              m.selected ? "border-foreground bg-foreground" : "border-border bg-card",
            )}
            style={toastShadow}
          >
            <Text
              className={cn(
                "text-[12px] font-bold",
                m.selected ? "text-background" : "text-foreground",
              )}
            >
              {m.label}
            </Text>
          </View>
        </Marker>
      ))}
    </MapView>
  );
}
