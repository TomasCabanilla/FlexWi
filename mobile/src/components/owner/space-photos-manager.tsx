import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { ImagePlus, Star, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { MAX_SPACE_PHOTOS, spacesApi } from "@/lib/api/venues";
import { colors } from "@/lib/theme";

/**
 * Fotos del espacio (hasta 3). Se cargan por URL: las fotos son públicas por diseño (las ve
 * cualquier profesional buscando dónde alquilar), a diferencia de los documentos de KYC que
 * van a storage privado con URL firmada.
 */
export function SpacePhotosManager({ spaceId }: { spaceId: string }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");

  const photosQuery = useQuery({
    queryKey: ["space", spaceId, "photos"],
    queryFn: () => spacesApi.listPhotos(spaceId),
  });

  const photos = photosQuery.data ?? [];
  const atLimit = photos.length >= MAX_SPACE_PHOTOS;
  const urlOk = /^https?:\/\//i.test(url.trim());

  const add = useMutation({
    mutationFn: () => spacesApi.addPhoto(spaceId, url.trim()),
    onSuccess: () => {
      setUrl("");
      toast.success("Foto agregada");
      void queryClient.invalidateQueries({ queryKey: ["space", spaceId, "photos"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos agregar la foto.")),
  });

  const remove = useMutation({
    mutationFn: (photoId: string) => spacesApi.removePhoto(spaceId, photoId),
    onSuccess: () => {
      toast.success("Foto eliminada");
      void queryClient.invalidateQueries({ queryKey: ["space", spaceId, "photos"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <View className="gap-4">
      {photosQuery.isLoading ? (
        <View className="flex-row gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[4/3] w-[31%]" />
          ))}
        </View>
      ) : photos.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {photos.map((p) => (
            <View
              key={p.id}
              className="relative aspect-[4/3] w-[31%] overflow-hidden rounded-xl border border-border"
            >
              <Image
                source={{ uri: p.url }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
              />
              {p.isPrimary ? (
                <View className="absolute left-1 top-1 flex-row items-center gap-0.5 rounded-full bg-foreground/85 px-1.5 py-0.5">
                  <Star size={8} color={colors.background} fill={colors.background} />
                  <Text className="text-[9px] font-bold text-background">Portada</Text>
                </View>
              ) : null}
              {/* Siempre visible: en un teléfono no hay hover donde esconder la acción. */}
              <Pressable
                accessibilityRole="button"
                onPress={() => remove.mutate(p.id)}
                hitSlop={6}
                accessibilityLabel="Eliminar foto"
                className="absolute right-1 top-1 size-7 items-center justify-center rounded-full bg-background/90"
              >
                <Trash2 size={13} color={colors.destructive} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <View className="items-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/40 py-8">
          <ImagePlus size={24} color={colors.mutedForeground} />
          <Text variant="label" className="font-medium">
            Todavía no cargaste fotos
          </Text>
          <Text variant="label" muted className="text-center">
            Los profesionales eligen mucho más rápido cuando ven el espacio.
          </Text>
        </View>
      )}

      {!atLimit ? (
        <View className="gap-2">
          <Input
            value={url}
            onChangeText={setUrl}
            placeholder="Pegá el link de una foto (https://…)"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Button loading={add.isPending} disabled={!urlOk} onPress={() => add.mutate()}>
            <ImagePlus size={16} color={colors.primaryForeground} />
            <Text variant="label" className="font-semibold text-primary-foreground">
              Agregar foto
            </Text>
          </Button>
        </View>
      ) : (
        <Text variant="label" muted>
          Llegaste al máximo de {MAX_SPACE_PHOTOS} fotos. Borrá una para subir otra.
        </Text>
      )}
    </View>
  );
}
