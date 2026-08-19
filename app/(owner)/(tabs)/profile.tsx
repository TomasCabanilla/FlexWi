import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { BadgeCheck, FileCheck2, LogOut } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { OnboardOwner } from "@/components/owner/onboard-owner";
import { RequestRoleCard } from "@/components/shared/request-role-card";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { ConfirmSheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { ownersApi } from "@/lib/api/venues";
import { useAuth } from "@/lib/auth/auth-context";
import { colors } from "@/lib/theme";

export default function OwnerProfile() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["owner", "me"],
    queryFn: () => ownersApi.myProfile(),
    retry: false,
  });

  const [businessName, setBusinessName] = useState("");
  const [cuit, setCuit] = useState("");
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    setBusinessName(p.businessName);
    setCuit(p.cuit ?? "");
  }, [profileQuery.data]);

  const update = useMutation({
    mutationFn: () =>
      ownersApi.updateProfile({
        businessName: businessName.trim(),
        cuit: cuit.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Datos actualizados");
      void queryClient.invalidateQueries({ queryKey: ["owner", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <ScreenLoader />
      </Screen>
    );
  }
  if (profileQuery.isError || !profileQuery.data) return <OnboardOwner />;

  const cuitOk = cuit.trim() === "" || /^\d{11}$/.test(cuit.trim());

  return (
    <Screen>
      <ScreenHeader title="Mi cuenta" description="Datos de tu negocio y de tu usuario." />

      <ScreenScroll
        refreshing={profileQuery.isFetching && !profileQuery.isLoading}
        onRefresh={() => void profileQuery.refetch()}
      >
        <Card className="gap-4 p-4">
          <View className="flex-row items-center gap-3">
            <Avatar firstName={user?.firstName} lastName={user?.lastName} size={56} rounded="xl" />
            <View className="min-w-0 flex-1">
              <Text variant="title" numberOfLines={1}>
                {user?.firstName} {user?.lastName}
              </Text>
              <Text variant="label" muted numberOfLines={1}>
                {user?.email}
              </Text>
            </View>
          </View>

          <Separator />

          <View className="flex-row items-center justify-between">
            <Text variant="label" muted>
              Email
            </Text>
            {user?.emailVerified ? (
              <View className="flex-row items-center gap-1">
                <BadgeCheck size={14} color={colors.success} />
                <Badge tone="success">Verificado</Badge>
              </View>
            ) : (
              <Badge tone="warning">Sin verificar</Badge>
            )}
          </View>
        </Card>

        <Section title="Datos del negocio">
          <Card className="gap-4 p-4">
            <Field label="Nombre del negocio">
              <Input value={businessName} onChangeText={setBusinessName} autoCapitalize="words" />
            </Field>

            <Field label="CUIT" error={cuitOk ? undefined : "11 dígitos, sin guiones"}>
              <Input
                value={cuit}
                onChangeText={setCuit}
                keyboardType="number-pad"
                maxLength={11}
                placeholder="20123456789"
              />
            </Field>

            <Button
              loading={update.isPending}
              disabled={!businessName.trim() || !cuitOk}
              onPress={() => update.mutate()}
            >
              Guardar cambios
            </Button>
          </Card>
        </Section>

        <Button variant="outline" onPress={() => router.push("/(owner)/documents" as never)}>
          <FileCheck2 size={16} color={colors.foreground} />
          <Text variant="label" className="font-semibold">
            Documentación del negocio
          </Text>
        </Button>

        <RequestRoleCard hide="OWNER" />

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
        onConfirm={() => {
          void logout().then(() => router.replace("/login"));
        }}
        title="¿Cerrar sesión?"
        description="Vas a tener que volver a entrar con tu email y contraseña."
        confirmLabel="Cerrar sesión"
        destructive
      />
    </Screen>
  );
}
