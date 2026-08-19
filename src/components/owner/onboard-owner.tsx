import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Screen, ScreenScroll } from "@/components/shared/screen";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { ownersApi } from "@/lib/api/venues";
import { colors } from "@/lib/theme";

/** Alta del perfil de dueño: aparece cuando `/owners/me` devuelve 404. */
export function OnboardOwner() {
  const queryClient = useQueryClient();
  const [businessName, setBusinessName] = useState("");
  const [cuit, setCuit] = useState("");

  const create = useMutation({
    mutationFn: () =>
      ownersApi.createProfile({
        businessName: businessName.trim(),
        cuit: cuit.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("¡Perfil de dueño creado!", "Ya podés publicar tu primer local.");
      void queryClient.invalidateQueries({ queryKey: ["owner", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear tu perfil.")),
  });

  const cuitOk = cuit.trim() === "" || /^\d{11}$/.test(cuit.trim());
  const canSubmit = businessName.trim().length > 0 && cuitOk;

  return (
    <Screen>
      <ScreenScroll contentClassName="pt-6">
        <Card className="gap-4 p-5">
          <View className="items-center gap-2">
            <View className="size-12 items-center justify-center rounded-full bg-accent">
              <Building2 size={24} color={colors.accentForeground} />
            </View>
            <Text variant="title" className="text-center">
              Registrá tu negocio
            </Text>
            <Text variant="body" muted className="text-center">
              Antes de publicar locales, contanos sobre tu negocio.
            </Text>
          </View>

          <Field label="Nombre del negocio">
            <Input
              value={businessName}
              onChangeText={setBusinessName}
              placeholder="Ej: Estudio Bienestar"
              autoCapitalize="words"
            />
          </Field>

          <Field label="CUIT (opcional)" error={cuitOk ? undefined : "11 dígitos, sin guiones"}>
            <Input
              value={cuit}
              onChangeText={setCuit}
              placeholder="20123456789"
              keyboardType="number-pad"
              maxLength={11}
            />
          </Field>

          <Button
            size="lg"
            loading={create.isPending}
            disabled={!canSubmit}
            onPress={() => create.mutate()}
          >
            Crear perfil
          </Button>
        </Card>
      </ScreenScroll>
    </Screen>
  );
}
