import { Pressable, View } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";

/**
 * Interruptor de encendido/apagado con su explicación al lado.
 *
 * Se usa este y no el `Switch` de React Native porque el nativo no toma los colores de la
 * paleta en Android sin pelearse con trackColor/thumbColor por plataforma, y además acá el
 * área tocable incluye la etiqueta.
 */
export function Switch({
  value,
  onChange,
  label,
  hint,
  disabled,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      className={cn("min-h-11 flex-row items-center gap-3 py-1", disabled && "opacity-50")}
      style={({ pressed }) => (pressed ? { opacity: 0.8 } : null)}
    >
      <View className="min-w-0 flex-1">
        <Text variant="body" className="font-medium">
          {label}
        </Text>
        {hint ? (
          <Text variant="label" muted>
            {hint}
          </Text>
        ) : null}
      </View>
      <View
        className={cn(
          "h-7 w-12 justify-center rounded-full px-0.5",
          value ? "bg-primary" : "bg-input",
        )}
      >
        <View className={cn("size-6 rounded-full bg-white", value && "self-end")} />
      </View>
    </Pressable>
  );
}
