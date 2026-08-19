import { Pressable, ScrollView, View } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { segmentShadow } from "@/lib/theme";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Contador al lado de la etiqueta, ej: "Activos 3". */
  count?: number;
}

/**
 * Control segmentado — el reemplazo de `<Tabs>` cuando hay pocas opciones fijas.
 *
 * A diferencia de las pestañas de web, acá el contenedor no scrollea: si no entran, la
 * pantalla necesita otro patrón (una hoja de filtros), no letra más chica.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <View className={cn("flex-row rounded-xl bg-muted p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            className={cn(
              "h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg",
              active && "bg-card",
            )}
            style={active ? segmentShadow : undefined}
          >
            <Text
              variant="label"
              className={cn("font-semibold", !active && "text-muted-foreground")}
            >
              {o.label}
            </Text>
            {o.count !== undefined && o.count > 0 ? (
              <View className={cn("rounded-full px-1.5", active ? "bg-accent" : "bg-card")}>
                <Text
                  className={cn(
                    "text-[11px] font-bold",
                    active ? "text-accent-foreground" : "text-muted-foreground",
                  )}
                >
                  {o.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Chip de filtro. Se usa en fila horizontal cuando las opciones son muchas o abiertas. */
export function Chip({
  active,
  onPress,
  children,
  className,
}: {
  active?: boolean;
  onPress: () => void;
  children: string;
  className?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      className={cn(
        "h-9 justify-center rounded-full border px-3.5",
        active ? "border-foreground bg-foreground" : "border-border bg-card",
        className,
      )}
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
    >
      <Text variant="label" className={cn("font-medium", active && "text-background")}>
        {children}
      </Text>
    </Pressable>
  );
}

/** Fila horizontal de chips con scroll, que sangra hasta los bordes de la pantalla. */
export function ChipRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-4"
      className={cn("-mx-4 grow-0", className)}
    >
      {children}
    </ScrollView>
  );
}
