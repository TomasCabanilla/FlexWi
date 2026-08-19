import { useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FlexiLogo } from "@/components/brand/flexi";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";

/**
 * Marco de las pantallas de autenticación.
 *
 * Todas comparten la misma estructura: logo, título, subtítulo y un formulario corto. En
 * web eso era una `Card` centrada dentro de un layout de grupo; acá el formulario ocupa el
 * ancho completo (una tarjeta con márgenes en 375px sólo desperdicia espacio) y el bloque
 * se centra verticalmente.
 *
 * `KeyboardAvoidingView` + `ScrollView` son obligatorios: sin eso el teclado tapa el botón
 * de enviar y el formulario queda sin salida.
 */
export function AuthShell({
  title,
  description,
  children,
  footer,
  back = true,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  back?: boolean;
}) {
  const router = useRouter();

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-6 py-8"
          keyboardShouldPersistTaps="handled"
        >
          {back ? (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Volver"
              className="-ml-2 mb-4 size-10 items-center justify-center rounded-full"
            >
              <ArrowLeft size={22} color={colors.foreground} />
            </Pressable>
          ) : null}

          <FlexiLogo size={34} />

          <View className="mt-5 gap-1.5">
            <Text variant="display">{title}</Text>
            {description ? (
              <Text variant="body" muted>
                {description}
              </Text>
            ) : null}
          </View>

          <View className="mt-7 gap-4">{children}</View>

          {footer ? <View className="mt-6 items-center">{footer}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Bloque de error del servidor, con el mismo tratamiento en las cinco pantallas. */
export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View className="rounded-xl border border-destructive/40 bg-destructive/5 p-3">
      <Text variant="label" className="text-destructive">
        {message}
      </Text>
    </View>
  );
}
