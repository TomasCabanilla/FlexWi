import { ScrollView, Pressable } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { addDays, dayLabel, isSameDay, startOfDay } from "@/lib/datetime";

/**
 * Carrusel de días. Reemplaza al `<input type="date">` para el caso más frecuente de la
 * app: elegir un día de las próximas dos semanas. Un toque en vez de abrir un calendario,
 * y se ve de un vistazo qué día de la semana cae cada fecha.
 */
export function DayStrip({
  value,
  onChange,
  days = 14,
  from,
  className,
}: {
  value: Date;
  onChange: (day: Date) => void;
  days?: number;
  /** Primer día ofrecido; por defecto hoy. */
  from?: Date;
  className?: string;
}) {
  const base = startOfDay(from ?? new Date());
  const today = new Date();
  const options = Array.from({ length: days }, (_, i) => addDays(base, i));

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-4"
      className={cn("-mx-4 grow-0", className)}
    >
      {options.map((d) => {
        const active = isSameDay(d, value);
        const l = dayLabel(d, today);
        return (
          <Pressable
            key={d.toISOString()}
            onPress={() => onChange(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            className={cn(
              "min-w-[74px] items-center rounded-2xl border px-3 py-2.5",
              active ? "border-foreground bg-foreground" : "border-border bg-card",
            )}
            style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
          >
            <Text
              className={cn(
                "text-[11px] font-medium",
                active ? "text-background/70" : "text-muted-foreground",
              )}
            >
              {l.top}
            </Text>
            <Text
              className={cn(
                "text-[15px] font-semibold",
                active ? "text-background" : "text-foreground",
              )}
            >
              {l.bottom}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
