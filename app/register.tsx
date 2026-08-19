import { useRouter } from "expo-router";
import { MailCheck } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Text } from "@/components/ui/text";
import { apiErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { colors } from "@/lib/theme";
import { emailSchema, passwordSchema, phoneSchema } from "@/lib/validation";

export default function RegisterScreen() {
  const { register: doRegister } = useAuth();
  const router = useRouter();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [dni, setDni] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  // Se validan los mismos esquemas que usa el backend, así el error se ve antes de mandar.
  const emailError =
    email && !emailSchema.safeParse(email).success ? "Ingresá un email válido" : undefined;
  const passwordError =
    password && !passwordSchema.safeParse(password).success
      ? "Mínimo 10 caracteres, con letras y números"
      : undefined;
  const phoneError =
    phone && !phoneSchema.safeParse(phone).success
      ? "Formato E.164, ej: +5491123456789"
      : undefined;

  const canSubmit =
    firstName.trim() &&
    lastName.trim() &&
    !emailError &&
    email &&
    !passwordError &&
    password &&
    !phoneError;

  async function onSubmit() {
    setError(null);
    setLoading(true);
    try {
      await doRegister({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: phone.trim() || undefined,
        dni: dni.trim() || undefined,
      });
      setDone(true);
    } catch (e) {
      setError(apiErrorMessage(e, "No pudimos completar el registro."));
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell
        back={false}
        title="Revisá tu email"
        description="Te mandamos un link para verificar tu cuenta. Después vas a poder iniciar sesión."
      >
        <View className="items-center gap-3 rounded-2xl border border-success/30 bg-success/5 p-6">
          <MailCheck size={32} color={colors.success} />
          <Text variant="body" muted className="text-center">
            Si no te llega en unos minutos, revisá la carpeta de spam.
          </Text>
        </View>
        <Button size="lg" onPress={() => router.replace("/login")}>
          Ir a iniciar sesión
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Creá tu cuenta"
      description="Te registrás como cliente. Después podés pedir acceso como profesional o dueño de local."
      footer={
        <View className="flex-row items-center gap-1">
          <Text variant="label" muted>
            ¿Ya tenés cuenta?
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/login")}
            hitSlop={8}
          >
            <Text variant="label" className="font-semibold text-primary">
              Iniciá sesión
            </Text>
          </Pressable>
        </View>
      }
    >
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Field label="Nombre">
            <Input
              value={firstName}
              onChangeText={setFirstName}
              autoCapitalize="words"
              autoComplete="given-name"
            />
          </Field>
        </View>
        <View className="flex-1">
          <Field label="Apellido">
            <Input
              value={lastName}
              onChangeText={setLastName}
              autoCapitalize="words"
              autoComplete="family-name"
            />
          </Field>
        </View>
      </View>

      <Field label="Email" error={emailError}>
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

      <Field label="Contraseña" error={passwordError}>
        <PasswordInput
          isNew
          value={password}
          onChangeText={setPassword}
          placeholder="Elegí una contraseña"
        />
        {!passwordError ? (
          <Text variant="label" muted className="mt-1">
            Mínimo 10 caracteres, con letras y números.
          </Text>
        ) : null}
      </Field>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Field label="Teléfono (opcional)" error={phoneError}>
            <Input
              value={phone}
              onChangeText={setPhone}
              placeholder="+5491123456789"
              keyboardType="phone-pad"
              autoComplete="tel"
            />
          </Field>
        </View>
        <View className="flex-1">
          <Field label="DNI (opcional)">
            <Input value={dni} onChangeText={setDni} keyboardType="number-pad" />
          </Field>
        </View>
      </View>

      <AuthError message={error} />

      <Button size="lg" loading={loading} disabled={!canSubmit} onPress={onSubmit}>
        Crear cuenta
      </Button>
    </AuthShell>
  );
}
