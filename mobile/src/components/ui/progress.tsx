import { View } from "react-native";
import { cn } from "@/lib/utils";

/** Barra de progreso. `value` es 0–1; se recorta para que un dato raro no rompa el layout. */
export function Progress({
  value,
  className,
  barClassName,
}: {
  value: number;
  className?: string;
  barClassName?: string;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ now: pct, min: 0, max: 100 }}
      className={cn("h-2 overflow-hidden rounded-full bg-muted", className)}
    >
      <View
        className={cn("h-full rounded-full bg-primary", barClassName)}
        style={{ width: `${pct}%` }}
      />
    </View>
  );
}
