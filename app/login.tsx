import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthError } from "@/components/auth/auth-shell";
import { Flexi } from "@/components/brand/flexi";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/text";
import { apiErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { prefs } from "@/lib/prefs";

export default function LoginScreen() {
  const { login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Si ya entró antes, el email viene puesto: sólo queda la contraseña.
  useEffect(() => {
    void prefs.getLastEmail().then((saved) => {
      if (saved) setEmail(saved);
    });
  }, []);

  async function onSubmit() {
    setError(null);
    setLoading(true);
    try {
      const clean = email.trim().toLowerCase();
      await login(clean, password);
      prefs.setLastEmail(remember ? clean : null);
      // La pantalla de índice decide la sección según el rol activo.
      router.replace("/");
    } catch (e) {
      setError(apiErrorMessage(e, "No pudimos iniciar sesión. Revisá tus datos."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-6 py-10"
          keyboardShouldPersistTaps="handled"
        >
          {/* Marca: Flexi grande y centrado. Es la primera pantalla que ve cualquiera. */}
          <View className="items-center gap-3">
            <View className="size-20 items-center justify-center rounded-3xl bg-accent">
              <Flexi mood="hola" size={46} />
            </View>
            <View className="items-center gap-1">
              <Text variant="display">FlexWi</Text>
              <Text variant="body" muted className="text-center">
                Reservá turnos, alquilá espacios o gestioná tu local.
              </Text>
            </View>
          </View>

          <View className="mt-8 gap-4">
            <Field label="Email">
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder="vos@ejemplo.com"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
                inputMode="email"
              />
            </Field>

            <Field label="Contraseña">
              <PasswordInput
                value={password}
                onChangeText={setPassword}
                placeholder="Tu contraseña"
                onSubmitEditing={onSubmit}
                returnKeyType="go"
              />
            </Field>

            <View className="flex-row items-center justify-between gap-3">
              <Checkbox
                checked={remember}
                onChange={setRemember}
                label="Recordarme"
                className="flex-1"
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/forgot-password")}
                hitSlop={8}
              >
                <Text variant="label" className="font-semibold text-primary">
                  Olvidé mi contraseña
                </Text>
              </Pressable>
            </View>

            <AuthError message={error} />

            <Button
              size="lg"
              loading={loading}
              disabled={!email.trim() || !password}
              onPress={onSubmit}
            >
              Entrar
            </Button>
          </View>

          <View className="mt-8 gap-4">
            <View className="flex-row items-center gap-3">
              <Separator className="flex-1" />
              <Text variant="label" muted>
                ¿Primera vez?
              </Text>
              <Separator className="flex-1" />
            </View>

            <Button variant="outline" size="lg" onPress={() => router.push("/register")}>
              Crear una cuenta
            </Button>

            <Text variant="label" muted className="text-center">
              Te registrás como cliente. Después podés pedir acceso como profesional o dueño de
              local.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
