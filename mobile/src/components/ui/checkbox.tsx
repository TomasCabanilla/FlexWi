import { Check } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Text } from "./text";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Casilla con etiqueta. El área tocable es toda la fila, no el cuadradito de 24px:
 * apuntarle a 24px con el pulgar es una fuente segura de frustración.
 */
export function Checkbox({
  checked,
  onChange,
  label,
  hint,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      className={cn(
        "min-h-11 flex-row items-center gap-3 py-1",
        disabled && "opacity-50",
        className,
      )}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
    >
      <View
        className={cn(
          "size-6 items-center justify-center rounded-md border",
          checked ? "border-primary bg-primary" : "border-input bg-card",
        )}
      >
        {checked ? <Check size={15} color={colors.primaryForeground} strokeWidth={3} /> : null}
      </View>
      <View className="min-w-0 flex-1">
        <Text variant="body">{label}</Text>
        {hint ? (
          <Text variant="label" muted>
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
