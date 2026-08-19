import { Clock } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";
import { labelToMinutes, minutesToLabel } from "@/lib/datetime";

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const MINUTES = [0, 15, 30, 45];

/**
 * Campo de hora "HH:mm" — el reemplazo de `<input type="time">`.
 *
 * Se elige de dos columnas (hora y minuto) en vez de escribir: en un teléfono tipear
 * "09:30" en un campo de texto pide teclado numérico, validación de formato y control del
 * cursor. Con dos listas no hay formato inválido posible.
 *
 * Los minutos van de a 15 porque toda la app trabaja en bloques de 15 (SLOT_STEP_MIN del
 * backend); ofrecer los 60 minutos sugeriría una precisión que el sistema no usa.
 */
export function TimeField({
  value,
  onChange,
  label,
  disabled,
  className,
}: {
  /** "HH:mm" */
  value: string;
  onChange: (next: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const minutes = labelToMinutes(value);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;

  const set = (h: number, m: number) => onChange(minutesToLabel(h * 60 + m));

  return (
    <>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${value}` : value}
        className={cn(
          "h-11 flex-row items-center justify-center gap-2 rounded-xl border border-input bg-card px-3",
          disabled && "opacity-50",
          className,
        )}
        style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
      >
        <Clock size={15} color={colors.mutedForeground} />
        <Text variant="body" className="font-semibold tabular-nums">
          {value}
        </Text>
      </Pressable>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={label ?? "Elegí la hora"}
        maxHeightRatio={0.7}
      >
        <View className="flex-row gap-3 pt-1">
          <View className="flex-1 gap-1.5">
            <Text variant="caption">Hora</Text>
            <ScrollView
              className="h-64 rounded-xl border border-border"
              contentContainerClassName="p-1.5 gap-1"
            >
              {HOURS.map((h) => (
                <Pressable
                  accessibilityRole="button"
                  key={h}
                  onPress={() => set(h, minute)}
                  className={cn(
                    "h-11 items-center justify-center rounded-lg",
                    h === hour && "bg-foreground",
                  )}
                >
                  <Text
                    variant="body"
                    className={cn("font-semibold tabular-nums", h === hour && "text-background")}
                  >
                    {String(h).padStart(2, "0")}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View className="flex-1 gap-1.5">
            <Text variant="caption">Minutos</Text>
            <View className="gap-1 rounded-xl border border-border p-1.5">
              {MINUTES.map((m) => (
                <Pressable
                  accessibilityRole="button"
                  key={m}
                  onPress={() => set(hour, m)}
                  className={cn(
                    "h-11 items-center justify-center rounded-lg",
                    m === minute && "bg-foreground",
                  )}
                >
                  <Text
                    variant="body"
                    className={cn("font-semibold tabular-nums", m === minute && "text-background")}
                  >
                    {String(m).padStart(2, "0")}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => setOpen(false)}
          className="mt-4 h-12 items-center justify-center rounded-xl bg-primary"
        >
          <Text variant="label" className="font-semibold text-primary-foreground">
            Listo · {value}
          </Text>
        </Pressable>
      </Sheet>
    </>
  );
}
