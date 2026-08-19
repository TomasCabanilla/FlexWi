import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";

export interface BarDatum {
  label: string;
  value: number;
}

/**
 * Gráfico de barras horizontales, hecho con vistas.
 *
 * En web esto era `recharts`, que no corre en React Native. Se rehace con barras
 * horizontales en lugar de verticales a propósito: en 375px de ancho las etiquetas de un
 * gráfico vertical se pisan o se rotan, y ambas cosas se leen mal. Horizontal, cada fila
 * tiene su etiqueta completa y el largo sigue siendo comparable de un vistazo.
 */
export function BarChart({
  data,
  formatValue,
}: {
  data: BarDatum[];
  formatValue?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));

  if (data.length === 0) {
    return (
      <Text variant="label" muted>
        Todavía no hay datos suficientes.
      </Text>
    );
  }

  return (
    <View className="gap-2.5">
      {data.map((d) => (
        <View key={d.label} className="gap-1">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text variant="label" numberOfLines={1} className="flex-1">
              {d.label}
            </Text>
            <Text variant="label" className="font-semibold tabular-nums">
              {formatValue ? formatValue(d.value) : d.value}
            </Text>
          </View>
          <View className="h-2 overflow-hidden rounded-full bg-muted">
            <View
              className="h-full rounded-full"
              style={{
                width: `${Math.max(2, (d.value / max) * 100)}%`,
                backgroundColor: colors.primary,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * Mapa de calor semanal: 7 filas (días) × 24 columnas (horas). Lo usa el dueño para ver a
 * qué hora se le llenan los espacios.
 */
export function DemandHeatmap({
  buckets,
}: {
  buckets: { dayOfWeek: number; hour: number; bookings: number }[];
}) {
  const DAYS = ["D", "L", "M", "M", "J", "V", "S"];
  const max = Math.max(1, ...buckets.map((b) => b.bookings));
  const byKey = new Map(buckets.map((b) => [`${b.dayOfWeek}-${b.hour}`, b.bookings]));

  // Sólo horario comercial: mostrar las 24 horas deja dos tercios de la grilla en blanco.
  const hours = Array.from({ length: 15 }, (_, i) => i + 7);

  return (
    <View className="gap-1">
      {DAYS.map((day, d) => (
        <View key={d} className="flex-row items-center gap-1">
          <Text variant="label" muted className="w-4">
            {day}
          </Text>
          <View className="flex-1 flex-row gap-0.5">
            {hours.map((h) => {
              const value = byKey.get(`${d}-${h}`) ?? 0;
              return (
                <View
                  key={h}
                  className="h-5 flex-1 rounded-sm"
                  style={{
                    backgroundColor: value === 0 ? colors.muted : colors.primary,
                    opacity: value === 0 ? 1 : 0.25 + (value / max) * 0.75,
                  }}
                />
              );
            })}
          </View>
        </View>
      ))}
      <View className="mt-1 flex-row justify-between">
        <Text variant="label" muted>
          7 h
        </Text>
        <Text variant="label" muted>
          21 h
        </Text>
      </View>
    </View>
  );
}
