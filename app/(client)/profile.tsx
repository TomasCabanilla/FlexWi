import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { BadgeCheck, LocateFixed, LogOut, MapPin } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { RequestRoleCard } from "@/components/shared/request-role-card";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { usersApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { toDateKey } from "@/lib/datetime";
import { formatDate } from "@/lib/format";
import { colors } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";

const ROLE_LABELS: Record<string, string> = {
  CLIENT: "Cliente",
  PROFESSIONAL: "Profesional",
  OWNER: "Dueño de local",
  ADMIN: "Administrador",
};

export default function ClientProfileScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const { status: geoStatus, coords, request: requestGeo, isFallback } = useGeolocation();

  const [birthdate, setBirthdate] = useState<Date | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      usersApi.updateClientProfile({
        birthdate: birthdate ? toDateKey(birthdate) : undefined,
        // A diferencia de la web, acá las coordenadas NUNCA se tipean: vienen del GPS. Pedirle
        // a alguien que escriba su latitud es la forma más rápida de guardar un dato inválido.
        refLatitude: isFallback ? undefined : coords.lat,
        refLongitude: isFallback ? undefined : coords.lng,
      }),
    onSuccess: () => toast.success("Perfil actualizado"),
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  if (!user) return null;

  return (
    <Screen>
      <ScreenHeader title="Mi cuenta" description="Tus datos y preferencias." back />

      <ScreenScroll>
        <Card className="gap-4 p-4">
          <View className="flex-row items-center gap-3">
            <Avatar firstName={user.firstName} lastName={user.lastName} size={56} rounded="xl" />
            <View className="min-w-0 flex-1">
              <Text variant="title" numberOfLines={1}>
                {user.firstName} {user.lastName}
              </Text>
              <Text variant="label" muted numberOfLines={1}>
                {user.email}
              </Text>
            </View>
          </View>

          <Separator />

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text variant="label" muted>
                Rol activo
              </Text>
              <Text variant="label" className="font-semibold">
                {ROLE_LABELS[user.activeRole] ?? user.activeRole}
              </Text>
            </View>
            <View className="flex-row items-center justify-between">
              <Text variant="label" muted>
                Email
              </Text>
              {user.emailVerified ? (
                <View className="flex-row items-center gap-1">
                  <BadgeCheck size={14} color={colors.success} />
                  <Badge tone="success">Verificado</Badge>
                </View>
              ) : (
                <Badge tone="warning">Sin verificar</Badge>
              )}
            </View>
          </View>
        </Card>

        <Section title="Ubicación de referencia">
          <Card className="gap-4 p-4">
            <Text variant="label" muted>
              La usamos para proponerte el local más cercano cuando reservás un turno.
            </Text>

            <View className="flex-row items-center gap-2.5 rounded-xl bg-muted px-3.5 py-3">
              <MapPin size={16} color={colors.mutedForeground} />
              <Text variant="label" className="flex-1">
                {geoStatus === "ready" && !isFallback
                  ? `Guardada: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`
                  : "Todavía no compartiste tu ubicación"}
              </Text>
            </View>

            <Button variant="outline" onPress={requestGeo} loading={geoStatus === "locating"}>
              <LocateFixed size={16} color={colors.foreground} />
              <Text variant="label" className="font-semibold">
                Usar mi ubicación actual
              </Text>
            </Button>

            <View className="gap-1.5">
              <Text variant="label" className="font-medium">
                Fecha de nacimiento
              </Text>
              <DateField
                value={birthdate}
                onChange={setBirthdate}
                placeholder="Elegí tu fecha de nacimiento"
                maxDate={new Date()}
              />
              {birthdate ? (
                <Text variant="label" muted>
                  {formatDate(birthdate)}
                </Text>
              ) : null}
            </View>

            <Button loading={save.isPending} onPress={() => save.mutate()}>
              Guardar cambios
            </Button>
          </Card>
        </Section>

        <RequestRoleCard hide="CLIENT" />

        <Button variant="outline" onPress={() => setConfirmLogout(true)}>
          <LogOut size={16} color={colors.foreground} />
          <Text variant="label" className="font-semibold">
            Cerrar sesión
          </Text>
        </Button>
      </ScreenScroll>

      <ConfirmSheet
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={() => void handleLogout()}
        title="¿Cerrar sesión?"
        description="Vas a tener que volver a entrar con tu email y contraseña."
        confirmLabel="Cerrar sesión"
        destructive
      />
    </Screen>
  );
}
