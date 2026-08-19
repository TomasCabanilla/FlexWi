import { Pressable, View, type ViewProps } from "react-native";
import { cn } from "@/lib/utils";
import { cardShadow } from "@/lib/theme";

/**
 * Tarjeta. La sombra se declara con las props nativas de elevación en vez de box-shadow:
 * en Android `shadow-*` de CSS no hace nada, hay que usar `elevation`.
 */
export function Card({ className, ...props }: ViewProps & { className?: string }) {
  return (
    <View
      className={cn("rounded-2xl border border-border bg-card", className)}
      style={cardShadow}
      {...props}
    />
  );
}

/**
 * Tarjeta que navega o dispara una acción, con feedback de presión.
 *
 * `accessibilityRole="button"` no es decorativo: es lo que hace que un lector de pantalla la
 * anuncie como pulsable y, en web, lo que le da el cursor de mano. Sin eso la tarjeta se ve
 * igual pero no se siente clickeable, que era el síntoma de "los botones andan mal".
 */
export function PressableCard({
  className,
  onPress,
  accessibilityLabel,
  children,
}: {
  className?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className={cn("rounded-2xl border border-border bg-card", className)}
      style={({ pressed }) => [cardShadow, { opacity: pressed ? 0.9 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

export function CardContent({ className, ...props }: ViewProps & { className?: string }) {
  return <View className={cn("p-4", className)} {...props} />;
}
