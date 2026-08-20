import { Image } from "expo-image";
import { BadgeCheck, MapPin, Star } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { StationLine } from "@/components/client/station-row";
import { Avatar } from "@/components/ui/avatar";
import { Text } from "@/components/ui/text";
import { formatPricePin } from "@/lib/format";
import { cardShadow, colors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { DiscoveredProfessional } from "@/lib/api/types";

export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

/**
 * Tarjeta de profesional liderada por la foto del trabajo.
 *
 * En este rubro la decisión se toma mirando resultados, no leyendo una bio: por eso la foto
 * ocupa el bloque completo y el nombre, el rating y el precio quedan encima o debajo, como
 * en cualquier marketplace visual. Una lista de filas con iniciales sobre círculos de color
 * no vende nada.
 *
 * `variant="carousel"` la fija en 260px para el scroll horizontal del inicio;
 * `variant="full"` la estira al ancho disponible para las listas verticales.
 */
export function ProCard({
  pro,
  onPress,
  variant = "full",
}: {
  pro: DiscoveredProfessional;
  onPress: () => void;
  variant?: "full" | "carousel";
}) {
  const [first, last] = pro.displayName.split(" ");
  const rating = Number(pro.averageRating);
  const cover = pro.coverUrl;
  // El bloque en curso gana sobre el próximo: "atendiendo ahora acá" decide una reserva.
  const station = pro.stationNow ?? pro.stations?.[0] ?? null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Ver el perfil de ${pro.displayName}`}
      className={cn("gap-2.5", variant === "carousel" ? "w-[260px]" : "w-full")}
      style={({ pressed }) => (pressed ? { opacity: 0.92 } : null)}
    >
      <View className="aspect-[4/3] w-full overflow-hidden rounded-2xl bg-muted" style={cardShadow}>
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <View className="size-full items-center justify-center bg-accent">
            <Avatar url={pro.avatarUrl} firstName={first} lastName={last} size={64} rounded="xl" />
          </View>
        )}

        {/* Precio sobre la foto: es el dato que se compara entre tarjetas de un vistazo. */}
        {pro.priceFrom ? (
          <View
            className="absolute bottom-2 left-2 rounded-full bg-card px-2.5 py-1"
            style={cardShadow}
          >
            {/* `formatPricePin` y no el compacto de Intl: aquel devolvía "$7 K" para $6.500
                y "$9 K" para $8.500 — a ese redondeo dos precios distintos se ven iguales. */}
            <Text className="text-[12px] font-bold text-foreground">
              desde {formatPricePin(pro.priceFrom)}
            </Text>
          </View>
        ) : null}

        {pro.distanceKm !== null ? (
          <View className="absolute right-2 top-2 flex-row items-center gap-1 rounded-full bg-card/95 px-2 py-1">
            <MapPin size={11} color={colors.mutedForeground} />
            <Text className="text-[11px] font-semibold text-foreground">
              {formatDistance(pro.distanceKm)}
            </Text>
          </View>
        ) : null}
      </View>

      <View className="gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Text variant="heading" numberOfLines={1} className="flex-1">
            {pro.displayName}
          </Text>
          {pro.isVerified ? <BadgeCheck size={15} color={colors.primary} /> : null}
          {rating > 0 ? (
            <View className="flex-row items-center gap-0.5">
              <Star size={12} color={colors.foreground} fill={colors.foreground} />
              <Text variant="label" className="font-semibold">
                {rating.toFixed(1)}
              </Text>
            </View>
          ) : null}
        </View>

        <Text variant="label" muted numberOfLines={1}>
          {pro.categories.map((c) => c.name).join(" · ") || "Profesional"}
          {rating > 0 ? ` · ${pro.totalReviews} reseñas` : " · Nuevo"}
        </Text>

        {/* Dónde lo atienden. Es el dato que faltaba: antes la tarjeta decía a cuántos
            kilómetros estaba un punto sin nombre, y el local recién aparecía después de
            pedir el turno. */}
        {station ? <StationLine station={station} /> : null}
      </View>
    </Pressable>
  );
}
