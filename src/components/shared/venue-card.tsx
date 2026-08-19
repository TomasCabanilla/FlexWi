import { Navigation } from "lucide-react-native";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { openDirections } from "@/lib/directions";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Pastilla informativa chica. Tres o cuatro por tarjeta; más que eso se vuelve ruido. */
export function InfoChip({
  children,
  tone = "neutral",
}: {
  children: string;
  tone?: "neutral" | "success" | "primary";
}) {
  const box = tone === "success" ? "bg-success/15" : tone === "primary" ? "bg-accent" : "bg-muted";
  const label =
    tone === "success"
      ? "text-success-foreground"
      : tone === "primary"
        ? "text-accent-foreground"
        : "text-muted-foreground";

  return (
    <View className={cn("rounded-full px-2.5 py-1", box)}>
      <Text className={cn("text-[12px] font-semibold", label)}>{children}</Text>
    </View>
  );
}

/**
 * Tarjeta del local donde ocurre el turno.
 *
 * Es la misma pieza en los tres momentos que importan —te proponen un lugar, el turno quedó
 * confirmado, y el día del turno— porque el dato que el cliente busca siempre es el mismo:
 * dónde queda, a qué distancia, hasta qué hora, y cómo llego. Repetir el bloque con
 * variantes distintas en cada pantalla era lo que hacía que costara encontrarlo.
 */
export function VenueCard({
  title = "Dónde te atienden",
  name,
  address,
  city,
  lat,
  lng,
  chips,
  timezoneNote,
  className,
}: {
  title?: string;
  name: string;
  address: string;
  city?: string | null;
  lat?: string | number | null;
  lng?: string | number | null;
  chips?: { label: string; tone?: "neutral" | "success" | "primary" }[];
  timezoneNote?: string;
  className?: string;
}) {
  const canNavigate = lat !== null && lat !== undefined && lng !== null && lng !== undefined;

  return (
    <Card className={cn("gap-3 p-4", className)}>
      <View className="gap-1">
        <Text variant="caption">{title}</Text>
        <Text variant="title" numberOfLines={2}>
          {name}
        </Text>
        <Text variant="body" muted>
          {address}
          {city ? `, ${city}` : ""}
        </Text>
      </View>

      {chips && chips.length > 0 ? (
        <View className="flex-row flex-wrap gap-1.5">
          {chips.map((c) => (
            <InfoChip key={c.label} tone={c.tone}>
              {c.label}
            </InfoChip>
          ))}
        </View>
      ) : null}

      {timezoneNote ? (
        <Text variant="label" muted>
          {timezoneNote}
        </Text>
      ) : null}

      {canNavigate ? (
        <Button variant="outline" onPress={() => void openDirections(lat!, lng!, name)}>
          <Navigation size={16} color={colors.foreground} />
          <Text variant="label" className="font-semibold">
            Cómo llegar
          </Text>
        </Button>
      ) : null}
    </Card>
  );
}
