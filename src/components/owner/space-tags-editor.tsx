import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { COMMON_AMENITIES, TagChip, toggleValue } from "@/components/owner/space-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { catalogApi } from "@/lib/api/catalog";
import { apiErrorMessage } from "@/lib/api/client";
import { spacesApi, type OwnerSpace } from "@/lib/api/venues";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Rubros y características de un espacio ya creado. Ambos se mandan como estado final
 * (reemplazo total), así el dueño ve lo que va a quedar en vez de encadenar altas y bajas.
 */
export function SpaceTagsEditor({ space, venueId }: { space: OwnerSpace; venueId: string }) {
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    setCategoryIds(space.categories.map((c) => c.category.id));
    setAmenities(space.amenities.map((a) => a.name));
  }, [space]);

  const save = useMutation({
    mutationFn: () => spacesApi.update(space.id, { categoryIds, amenities }),
    onSuccess: () => {
      toast.success("Guardado");
      void queryClient.invalidateQueries({ queryKey: ["venue", venueId, "spaces"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los cambios.")),
  });

  function addCustom() {
    const clean = custom.trim();
    if (!clean) return;
    if (!amenities.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      setAmenities((prev) => [...prev, clean]);
    }
    setCustom("");
  }

  const dirty =
    JSON.stringify([...categoryIds].sort()) !==
      JSON.stringify(space.categories.map((c) => c.category.id).sort()) ||
    JSON.stringify([...amenities].sort()) !==
      JSON.stringify(space.amenities.map((a) => a.name).sort());

  const extra = amenities.filter((a) => !COMMON_AMENITIES.includes(a));

  return (
    <View className="gap-5">
      <View className="gap-2">
        <View>
          <Text variant="label" className="font-medium">
            Rubros habilitados
          </Text>
          <Text variant="label" muted>
            Solo estos profesionales lo ven al filtrar. Sin ninguno marcado, lo ve cualquiera.
          </Text>
        </View>
        {categoriesQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {(categoriesQuery.data ?? []).map((c) => (
              <TagChip
                key={c.id}
                active={categoryIds.includes(c.id)}
                onPress={() => setCategoryIds((prev) => toggleValue(prev, c.id))}
              >
                {c.name}
              </TagChip>
            ))}
          </View>
        )}
      </View>

      <View className="gap-2">
        <Text variant="label" className="font-medium">
          Características
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {COMMON_AMENITIES.map((a) => (
            <TagChip
              key={a}
              active={amenities.includes(a)}
              onPress={() => setAmenities((prev) => toggleValue(prev, a))}
            >
              {a}
            </TagChip>
          ))}
        </View>

        {extra.length > 0 ? (
          <View className="flex-row flex-wrap gap-2">
            {extra.map((a) => (
              <View
                key={a}
                className="h-9 flex-row items-center gap-1 rounded-full border border-primary bg-primary px-3"
              >
                <Text variant="label" className="font-medium text-primary-foreground">
                  {a}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setAmenities((prev) => prev.filter((x) => x !== a))}
                  hitSlop={8}
                  accessibilityLabel={`Quitar ${a}`}
                >
                  <X size={13} color={colors.primaryForeground} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <Input
              value={custom}
              onChangeText={setCustom}
              placeholder="Agregar otra…"
              onSubmitEditing={addCustom}
              returnKeyType="done"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={addCustom}
            disabled={!custom.trim()}
            className={cn(
              "h-12 flex-row items-center gap-1.5 rounded-xl border border-border px-3",
              !custom.trim() && "opacity-40",
            )}
          >
            <Plus size={14} color={colors.foreground} />
            <Text variant="label" className="font-medium">
              Sumar
            </Text>
          </Pressable>
        </View>
      </View>

      <Button loading={save.isPending} disabled={!dirty} onPress={() => save.mutate()}>
        {dirty ? "Guardar cambios" : "Sin cambios"}
      </Button>
    </View>
  );
}
