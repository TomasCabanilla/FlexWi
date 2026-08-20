import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LocateFixed, Sparkles } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Screen, ScreenScroll } from "@/components/shared/screen";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { colors } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";

/** El slug viaja en la URL pública: se normaliza mientras se escribe, no al enviar. */
function toSlug(value: string): string {
  return (
    value
      .toLowerCase()
      // NFD separa la tilde de la letra; el rango de marcas combinantes borra sólo la tilde,
      // así "José" queda "jose" y no "jos".
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 60)
  );
}

/**
 * Alta del perfil profesional. Aparece cuando `/professionals/me` devuelve 404, es decir
 * cuando alguien tiene el rol aprobado pero todavía no creó su perfil.
 *
 * Diferencia con la web: la ubicación base sale del GPS y no de dos campos de latitud y
 * longitud. Nadie sabe su latitud de memoria.
 */
export function OnboardProfessional() {
  const queryClient = useQueryClient();
  const { status: geoStatus, coords, request: requestGeo, isFallback } = useGeolocation(false);

  const [displayName, setDisplayName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [bio, setBio] = useState("");
  const [radius, setRadius] = useState("15");

  const create = useMutation({
    mutationFn: () =>
      professionalsApi.createProfile({
        displayName: displayName.trim(),
        slug: slug.trim(),
        bio: bio.trim() || undefined,
        baseLatitude: isFallback ? undefined : coords.lat,
        baseLongitude: isFallback ? undefined : coords.lng,
        serviceRadiusKm: radius ? Number(radius) : undefined,
      }),
    onSuccess: () => {
      toast.success("¡Perfil creado!", "Ahora cargá tus servicios y horarios.");
      void queryClient.invalidateQueries({ queryKey: ["professional", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear tu perfil.")),
  });

  const canSubmit = displayName.trim().length > 0 && /^[a-z0-9-]+$/.test(slug.trim());

  return (
    <Screen>
      <ScreenScroll contentClassName="pt-6">
        <Card className="gap-4 p-5">
          <View className="items-center gap-2">
            <View className="size-12 items-center justify-center rounded-full bg-accent">
              <Sparkles size={24} color={colors.accentForeground} />
            </View>
            <Text variant="title" className="text-center">
              Creá tu perfil profesional
            </Text>
            <Text variant="body" muted className="text-center">
              Esto es lo que van a ver tus clientes en tu link público.
            </Text>
          </View>

          <Field label="Nombre público">
            <Input
              value={displayName}
              onChangeText={(v) => {
                setDisplayName(v);
                if (!slugTouched) setSlug(toSlug(v));
              }}
              placeholder="Ej: Juan Pérez"
              autoCapitalize="words"
            />
          </Field>

          <Field label="Usuario (para tu link)">
            <Input
              value={slug}
              onChangeText={(v) => {
                setSlugTouched(true);
                setSlug(toSlug(v));
              }}
              placeholder="juan-perez"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text variant="label" muted className="mt-1">
              flexwi.com/pro/{slug || "tu-usuario"}
            </Text>
          </Field>

          <Field label="Bio (opcional)">
            <Textarea
              value={bio}
              onChangeText={setBio}
              maxLength={1000}
              placeholder="Contá tu experiencia…"
            />
          </Field>

          <View className="gap-1.5">
            <Text variant="label" className="font-medium">
              Ubicación base (opcional)
            </Text>
            <Text variant="label" muted>
              La usamos para ordenar por cercanía los locales que te ofrecemos.
            </Text>
            <Button variant="outline" onPress={requestGeo} loading={geoStatus === "locating"}>
              <LocateFixed size={16} color={colors.foreground} />
              <Text variant="label" className="font-semibold">
                {geoStatus === "ready" ? "Ubicación lista" : "Usar mi ubicación"}
              </Text>
            </Button>
          </View>

          <Field label="Radio de servicio (km)">
            <Input
              value={radius}
              onChangeText={setRadius}
              keyboardType="number-pad"
              placeholder="15"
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
