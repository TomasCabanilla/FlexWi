import { forwardRef } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { colors } from "@/lib/theme";
import { Text } from "./text";
import { cn } from "@/lib/utils";

/**
 * Campo de texto. Altura 48 (contra 40 en web): en un teléfono el campo se toca con el dedo
 * y además necesita espacio para que el teclado del sistema no lo tape visualmente.
 */
export interface InputProps extends TextInputProps {
  className?: string;
  error?: string;
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  { className, error, ...props },
  ref,
) {
  return (
    <View>
      <TextInput
        ref={ref}
        placeholderTextColor={colors.placeholder}
        className={cn(
          "h-12 rounded-xl border bg-card px-3.5 text-[15px] text-foreground",
          error ? "border-destructive" : "border-input",
          className,
        )}
        {...props}
      />
      {error ? (
        <Text variant="label" className="mt-1 text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
});

/** Campo con etiqueta arriba: el patrón que se repite en todos los formularios. */
export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-1.5">
      <Text variant="label" className="font-medium">
        {label}
      </Text>
      {children}
      {error ? (
        <Text variant="label" className="text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
