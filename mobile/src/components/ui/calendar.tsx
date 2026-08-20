import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";
import { MONTHS_LONG, WEEKDAYS_SHORT, isSameDay, monthGrid, startOfDay } from "@/lib/datetime";

/**
 * Calendario mensual. Se usa cuando la fecha puede estar lejos (fin de una promoción,
 * rango de un reporte) y el carrusel de 14 días no alcanza.
 *
 * Cada celda es un cuadrado que ocupa 1/7 del ancho: a 375px eso da ~47px de lado, arriba
 * del mínimo táctil de 44. Por eso el número va solo, sin nada más adentro.
 */
export function Calendar({
  value,
  onChange,
  minDate,
  maxDate,
}: {
  value?: Date | null;
  onChange: (d: Date) => void;
  minDate?: Date;
  maxDate?: Date;
}) {
  const anchor = value ?? new Date();
  const [cursor, setCursor] = useState(() => new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  const weeks = monthGrid(cursor.getFullYear(), cursor.getMonth());
  const today = new Date();

  const disabled = (d: Date): boolean => {
    if (minDate && startOfDay(d) < startOfDay(minDate)) return true;
    if (maxDate && startOfDay(d) > startOfDay(maxDate)) return true;
    return false;
  };

  const shiftMonth = (delta: number) =>
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          onPress={() => shiftMonth(-1)}
          hitSlop={8}
          accessibilityLabel="Mes anterior"
          className="size-10 items-center justify-center rounded-full"
        >
          <ChevronLeft size={20} color={colors.foreground} />
        </Pressable>
        <Text variant="heading">
          {MONTHS_LONG[cursor.getMonth()]} {cursor.getFullYear()}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => shiftMonth(1)}
          hitSlop={8}
          accessibilityLabel="Mes siguiente"
          className="size-10 items-center justify-center rounded-full"
        >
          <ChevronRight size={20} color={colors.foreground} />
        </Pressable>
      </View>

      <View className="flex-row">
        {WEEKDAYS_SHORT.map((w) => (
          <View key={w} className="flex-1 items-center py-1">
            <Text variant="caption">{w.slice(0, 2)}</Text>
          </View>
        ))}
      </View>

      {weeks.map((week, wi) => (
        <View key={wi} className="flex-row">
          {week.map((d, di) => {
            if (!d) return <View key={di} className="flex-1 aspect-square" />;
            const selected = value ? isSameDay(d, value) : false;
            const off = disabled(d);
            return (
              <Pressable
                key={di}
                disabled={off}
                onPress={() => onChange(d)}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: off }}
                className="flex-1 aspect-square items-center justify-center p-0.5"
              >
                <View
                  className={cn(
                    "size-full items-center justify-center rounded-xl",
                    selected && "bg-foreground",
                    !selected && isSameDay(d, today) && "border border-primary",
                  )}
                >
                  <Text
                    variant="body"
                    className={cn(
                      "font-medium",
                      selected && "text-background",
                      off && "text-muted-foreground opacity-40",
                    )}
                  >
                    {d.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
