import { useRouter } from "expo-router";
import { MailCheck } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { authApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { colors } from "@/lib/theme";
import { emailSchema } from "@/lib/validation";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const emailError =
    email && !emailSchema.safeParse(email).success ? "Ingresá un email válido" : undefined;

  async function onSubmit() {
    setError(null);
    setLoading(true);
    try {
      await authApi.requestPasswordReset(email.trim().toLowerCase());
      setDone(true);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell
        back={false}
        title="Revisá tu email"
        description="Si esa cuenta existe, te mandamos las instrucciones para restablecer tu contraseña."
      >
        <View className="items-center gap-3 rounded-2xl border border-success/30 bg-success/5 p-6">
          <MailCheck size={32} color={colors.success} />
          <Text variant="body" muted className="text-center">
            El link vence en un rato. Si no llega, revisá spam y volvé a pedirlo.
          </Text>
        </View>
        <Button size="lg" onPress={() => router.replace("/login")}>
          Volver a iniciar sesión
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Recuperar contraseña"
      description="Te mandamos un link por email para restablecerla."
    >
      <Field label="Email" error={emailError}>
        <Input
          value={email}
          onChangeText={setEmail}
          placeholder="vos@ejemplo.com"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
          onSubmitEditing={onSubmit}
          returnKeyType="send"
        />
      </Field>

      <AuthError message={error} />

      <Button
        size="lg"
        loading={loading}
        disabled={!email.trim() || !!emailError}
        onPress={onSubmit}
      >
        Enviar instrucciones
      </Button>
    </AuthShell>
  );
}
