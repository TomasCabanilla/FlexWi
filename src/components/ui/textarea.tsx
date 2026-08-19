import { forwardRef } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";

/**
 * Texto largo. `textAlignVertical="top"` es obligatorio en Android: sin eso el cursor
 * arranca centrado verticalmente y el campo parece roto.
 */
export const Textarea = forwardRef<
  TextInput,
  TextInputProps & { className?: string; error?: string }
>(function Textarea({ className, error, ...props }, ref) {
  return (
    <View>
      <TextInput
        ref={ref}
        multiline
        textAlignVertical="top"
        placeholderTextColor={colors.placeholder}
        className={cn(
          "min-h-24 rounded-xl border bg-card px-3.5 py-3 text-[15px] leading-[22px] text-foreground",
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
