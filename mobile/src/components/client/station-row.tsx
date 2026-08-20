import { MapPin } from "lucide-react-native";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import type { ProfessionalStation } from "@/lib/api/types";

/** "hoy 14:00 → 18:00" / "jue 12 · 09:00 → 13:00". El día sólo aparece si no es hoy. */
function formatBlock(station: ProfessionalStation): string {
  const start = new Date(station.startDatetime);
  const end = new Date(station.endDatetime);
  if (Number.isNaN(start.getTime())) return "";

  const hour = new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const esHoy = start.toDateString() === new Date().toDateString();
  const dia = esHoy
    ? "hoy"
    : new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric" }).format(start);

  return `${dia} · ${hour.format(start)} → ${hour.format(end)}`;
}

/**
 * Dónde atiende el profesional.
 *
 * El alquiler de un espacio dejó de ser sólo un dato entre el profesional y el dueño: es la
 * dirección a la que el cliente tiene que ir. Se muestra el local y la franja, porque un
 * local sin horario no alcanza para decidir — el profesional está ahí un rato, no siempre.
 */
export function StationRow({
  station,
  compact,
}: {
  station: ProfessionalStation;
  compact?: boolean;
}) {
  return (
    <View className="flex-row items-start gap-2.5">
      <View
        className={
          station.inProgress
            ? "size-9 items-center justify-center rounded-xl bg-success/15"
            : "size-9 items-center justify-center rounded-xl bg-accent"
        }
      >
        <MapPin
          size={16}
          color={station.inProgress ? colors.successForeground : colors.accentForeground}
        />
      </View>

      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-2">
          <Text variant="label" numberOfLines={1} className="flex-1 font-semibold">
            {station.venueName}
          </Text>
          {station.inProgress ? <Badge tone="success">Atendiendo ahora</Badge> : null}
        </View>
        <Text variant="label" muted numberOfLines={1}>
          {station.address}
        </Text>
        {!compact ? (
          <Text variant="label" muted numberOfLines={1}>
            {formatBlock(station)} · {station.spaceName}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Versión de una línea para la tarjeta del listado, donde no hay lugar para el bloque
 * completo. Sin esto la tarjeta seguía diciendo sólo el nombre y la distancia, que era
 * justamente el problema: el cliente no sabía a dónde iba.
 */
export function StationLine({ station }: { station: ProfessionalStation }) {
  return (
    <View className="flex-row items-center gap-1">
      <MapPin
        size={11}
        color={station.inProgress ? colors.successForeground : colors.mutedForeground}
      />
      <Text
        variant="label"
        numberOfLines={1}
        className={
          station.inProgress ? "flex-1 font-medium text-success" : "flex-1 text-muted-foreground"
        }
      >
        {station.inProgress ? "Atendiendo en " : "En "}
        {station.venueName}
      </Text>
    </View>
  );
}
