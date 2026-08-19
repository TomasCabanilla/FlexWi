import { View } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";

/**
 * Chip de estado. Los colores de tinte usan el `-foreground` oscuro que calibramos para la
 * web: sobre un fondo al 15-20% de opacidad el texto tiene que ser oscuro, no blanco
 * (ese era el bug de contraste 1.23:1 que arreglamos allá).
 */
export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const TONES: Record<BadgeTone, { box: string; label: string }> = {
  neutral: { box: "bg-muted", label: "text-muted-foreground" },
  info: { box: "bg-accent", label: "text-accent-foreground" },
  success: { box: "bg-success/15", label: "text-success-foreground" },
  warning: { box: "bg-warning/20", label: "text-warning-foreground" },
  danger: { box: "bg-destructive/10", label: "text-destructive" },
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: string;
  tone?: BadgeTone;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <View className={cn("self-start rounded-full px-2.5 py-1", t.box, className)}>
      <Text className={cn("text-[12px] font-semibold", t.label)}>{children}</Text>
    </View>
  );
}
