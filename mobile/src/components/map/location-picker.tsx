import { LocateFixed } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import MapView, { Marker, PROVIDER_DEFAULT } from "react-native-maps";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";

export interface LatLng {
  lat: number;
  lng: number;
}

/** Centro por defecto cuando no hay GPS ni punto elegido: Córdoba capital. */
export const DEFAULT_CENTER: LatLng = { lat: -31.4201, lng: -64.1888 };

/**
 * Elección del punto exacto de un local.
 *
 * Antes esto dependía sólo del GPS, y si el permiso se negaba el dueño quedaba sin forma de
 * publicar. Ahora el GPS es un atajo (“estoy parado en el local”) y el mapa es la garantía:
 * siempre se puede tocar para poner el pin, que además es más preciso que el GPS de un
 * teléfono adentro de un edificio.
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
  const [region] = useState(value ?? DEFAULT_CENTER);

  async function useMyLocation() {
    await request();
  }

  // Cuando el GPS responde y todavía no había punto, lo tomamos como propuesta inicial.
  const effective = value ?? (!isFallback ? coords : null);

  return (
    <View className="gap-2">
      <View className="overflow-hidden rounded-2xl border border-border" style={{ height }}>
        <MapView
          provider={PROVIDER_DEFAULT}
          style={{ flex: 1 }}
          initialRegion={{
            latitude: region.lat,
            longitude: region.lng,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          }}
          onPress={(e) =>
            onChange({
              lat: e.nativeEvent.coordinate.latitude,
              lng: e.nativeEvent.coordinate.longitude,
            })
          }
        >
          {effective ? (
            <Marker
              coordinate={{ latitude: effective.lat, longitude: effective.lng }}
              draggable
              onDragEnd={(e) =>
                onChange({
                  lat: e.nativeEvent.coordinate.latitude,
                  lng: e.nativeEvent.coordinate.longitude,
                })
              }
            />
          ) : null}
        </MapView>
      </View>

      <Button
        variant="outline"
        size="sm"
        loading={status === "locating"}
        onPress={() => void useMyLocation()}
      >
        <LocateFixed size={15} color={colors.foreground} />
        <Text variant="label" className="font-semibold">
          Estoy en el local
        </Text>
      </Button>

      <Text variant="label" muted>
        {effective
          ? `Punto elegido: ${effective.lat.toFixed(5)}, ${effective.lng.toFixed(5)}`
          : "Tocá el mapa para marcar dónde queda el local."}
      </Text>
    </View>
  );
}
