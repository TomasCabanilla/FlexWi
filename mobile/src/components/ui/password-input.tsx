import { Eye, EyeOff } from "lucide-react-native";
import { forwardRef, useState } from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import { Text } from "./text";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Campo de contraseña con ojo para mostrarla.
 *
 * En un teléfono se escribe mal y a ciegas: sin poder ver lo que se tipeó, el error más común
 * ("no puedo entrar") es en realidad una letra mal puesta. El ojo resuelve eso sin bajar la
 * seguridad — arranca oculta y el usuario decide.
 *
 * `autoComplete` + `textContentType` son lo que permite que el llavero de iOS/Android y el
 * gestor del navegador ofrezcan guardar y autocompletar. Sin ambos, el prompt no aparece.
 */
export const PasswordInput = forwardRef<
  TextInput,
  TextInputProps & { className?: string; error?: string; isNew?: boolean }
>(function PasswordInput({ className, error, isNew, ...props }, ref) {
  const [visible, setVisible] = useState(false);

  return (
    <View>
      <View className="relative justify-center">
        <TextInput
          ref={ref}
          placeholderTextColor={colors.placeholder}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={isNew ? "new-password" : "password"}
          textContentType={isNew ? "newPassword" : "password"}
          className={cn(
            "h-12 rounded-xl border bg-card pl-3.5 pr-12 text-[15px] text-foreground",
            error ? "border-destructive" : "border-input",
            className,
          )}
          {...props}
        />
        <Pressable
          onPress={() => setVisible((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          hitSlop={8}
          className="absolute right-1 size-11 items-center justify-center rounded-full"
        >
          {visible ? (
            <EyeOff size={18} color={colors.mutedForeground} />
          ) : (
            <Eye size={18} color={colors.mutedForeground} />
          )}
        </Pressable>
      </View>

      {error ? (
        <Text variant="label" className="mt-1 text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
});
