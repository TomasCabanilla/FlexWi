import { View } from "react-native";
import { Flexi, type FlexiMood } from "@/components/brand/flexi";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";

type IconComponent = React.ComponentType<{ size?: number; color?: string }>;

/**
 * Estado vacío. Por defecto aparece Flexi durmiendo: un vacío es lo más frustrante de una
 * app nueva, y la mascota lo vuelve una pausa y no un error. `mood="busca"` para cuando sí
 * se buscó y no hubo resultados — es una situación distinta y conviene que se note.
 *
 * `icon` sigue soportado para las pantallas que quieren el ícono de su dominio.
 */
export function EmptyState({
  icon: Icon,
  mood = "duerme",
  title,
  description,
  action,
  className,
}: {
  icon?: IconComponent;
  mood?: FlexiMood | "none";
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <View
      className={cn(
        "items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-muted/40 px-6 py-12",
        className,
      )}
    >
      {Icon ? (
        <View className="size-12 items-center justify-center rounded-full bg-muted">
          <Icon size={24} color={colors.mutedForeground} />
        </View>
      ) : mood !== "none" ? (
        // Atenuado a propósito: acompaña, no compite con el mensaje ni con el botón.
        <Flexi mood={mood} size={64} color="#B9BAE2" />
      ) : null}

      <View className="gap-1">
        <Text variant="heading" className="text-center">
          {title}
        </Text>
        {description ? (
          <Text variant="body" muted className="text-center">
            {description}
          </Text>
        ) : null}
      </View>

      {action}
    </View>
  );
}

/**
 * Error de carga. Se distingue del vacío a propósito: "no hay nada" y "no pudimos traerlo"
 * piden acciones distintas, y mezclarlos hace que la gente crea que perdió sus datos.
 */
export function ErrorState({
  message = "No pudimos cargar esta información.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View className="items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-6 py-10">
      <Flexi mood="piensa" size={56} color="#E08A98" />
      <Text variant="body" className="text-center">
        {message}
      </Text>
      {onRetry ? (
        <Button variant="outline" size="sm" onPress={onRetry}>
          Reintentar
        </Button>
      ) : null}
    </View>
  );
}
