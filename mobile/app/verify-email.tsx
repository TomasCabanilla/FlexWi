import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, MailCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { authApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { colors } from "@/lib/theme";

/** Confirmación de email. Se entra por deep link: `flexwi://verify-email?token=…`. */
export default function VerifyEmailScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const router = useRouter();
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setState("error");
      setError("Falta el token de verificación. Revisá el link de tu email.");
      return;
    }
    authApi
      .verifyEmail(token)
      .then(() => setState("ok"))
      .catch((err) => {
        setState("error");
        setError(apiErrorMessage(err, "El link no es válido o ya venció."));
      });
  }, [token]);

  if (state === "loading") {
    return (
      <AuthShell back={false} title="Verificando tu email" description="Un segundo…">
        <View className="items-center py-6">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </AuthShell>
    );
  }

  const ok = state === "ok";

  return (
    <AuthShell
      back={false}
      title={ok ? "Email verificado" : "No pudimos verificar tu email"}
      description={ok ? "Ya podés iniciar sesión con tu cuenta." : undefined}
    >
      <View
        className={
          ok
            ? "items-center gap-3 rounded-2xl border border-success/30 bg-success/5 p-6"
            : "items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-6"
        }
      >
        {ok ? (
          <MailCheck size={32} color={colors.success} />
        ) : (
          <CircleAlert size={32} color={colors.destructive} />
        )}
        {!ok && error ? (
          <Text variant="body" className="text-center">
            {error}
          </Text>
        ) : null}
      </View>

      <Button size="lg" onPress={() => router.replace("/login")}>
        Ir a iniciar sesión
      </Button>
    </AuthShell>
  );
}
