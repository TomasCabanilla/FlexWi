import { Star } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";

/** Puntaje de solo lectura. Se rellenan las estrellas enteras: media estrella no se lee a 12px. */
export function RatingStars({
  rating,
  size = 13,
  showNumber = true,
  count,
}: {
  rating: number | string;
  size?: number;
  showNumber?: boolean;
  count?: number;
}) {
  const value = Number(rating);
  if (!Number.isFinite(value) || value <= 0) {
    return (
      <Text variant="label" muted>
        Nuevo
      </Text>
    );
  }

  return (
    <View className="flex-row items-center gap-1">
      <Star size={size} color={colors.foreground} fill={colors.foreground} />
      {showNumber ? (
        <Text variant="label" className="font-semibold">
          {value.toFixed(1)}
        </Text>
      ) : null}
      {count !== undefined ? (
        <Text variant="label" muted>
          ({count})
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Entrada de puntaje. Estrellas de 40px con separación: en el diálogo de reseña este es el
 * único control obligatorio, así que tiene que acertarse al primer toque.
 */
export function StarRatingInput({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <View className="flex-row gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          disabled={disabled}
          onPress={() => onChange(n)}
          accessibilityRole="radio"
          accessibilityState={{ selected: n <= value }}
          accessibilityLabel={`${n} de 5`}
          hitSlop={4}
          className="size-11 items-center justify-center"
        >
          <Star
            size={32}
            color={n <= value ? colors.warning : colors.input}
            fill={n <= value ? colors.warning : "transparent"}
          />
        </Pressable>
      ))}
    </View>
  );
}
