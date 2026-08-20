import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleCheck } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Text } from "@/components/ui/text";
import { authApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { colors } from "@/lib/theme";
import { passwordSchema } from "@/lib/validation";

/**
 * Nueva contraseña.
 *
 * El token llega por deep link (`flexwi://reset-password?token=…`) desde el mail. Si alguien
 * abre la pantalla sin token, se lo decimos en vez de dejarlo completar un formulario que
 * va a fallar recién al enviar.
 */
export default function ResetPasswordScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const router = useRouter();

  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const passwordError =
    newPassword && !passwordSchema.safeParse(newPassword).success
      ? "Mínimo 10 caracteres, con letras y números"
      : undefined;
  const confirmError =
    confirm && confirm !== newPassword ? "Las contraseñas no coinciden" : undefined;

  async function onSubmit() {
    if (!token) {
      setError("Falta el token del link. Pedí uno nuevo desde “Olvidé mi contraseña”.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await authApi.resetPassword(token, newPassword);
      setDone(true);
    } catch (e) {
      setError(apiErrorMessage(e, "El link no es válido o ya venció."));
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell
        back={false}
        title="Contraseña actualizada"
        description="Ya podés entrar con tu nueva contraseña."
      >
        <View className="items-center gap-3 rounded-2xl border border-success/30 bg-success/5 p-6">
          <CircleCheck size={32} color={colors.success} />
        </View>
        <Button size="lg" onPress={() => router.replace("/login")}>
          Ir a iniciar sesión
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Nueva contraseña" description="Elegí una contraseña nueva para tu cuenta.">
      {!token ? (
        <View className="rounded-xl border border-warning/40 bg-warning/5 p-3.5">
          <Text variant="label">
            Abrí esta pantalla desde el link que te llegó por mail. Si venció, pedí uno nuevo desde
            “Olvidé mi contraseña”.
          </Text>
        </View>
      ) : null}

      <Field label="Nueva contraseña" error={passwordError}>
        <PasswordInput
          isNew
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="Elegí una contraseña"
        />
      </Field>

      <Field label="Confirmar contraseña" error={confirmError}>
        <PasswordInput
          isNew
          value={confirm}
          onChangeText={setConfirm}
          placeholder="Repetila"
          onSubmitEditing={onSubmit}
          returnKeyType="go"
        />
      </Field>

      <AuthError message={error} />

      <Button
        size="lg"
        loading={loading}
        disabled={!token || !newPassword || !!passwordError || !!confirmError || !confirm}
        onPress={onSubmit}
      >
        Guardar contraseña
      </Button>
    </AuthShell>
  );
}
