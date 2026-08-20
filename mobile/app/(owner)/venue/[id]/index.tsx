import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronRight, ImageOff, LayoutGrid, Plus, TriangleAlert } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { SpaceFormSheet } from "@/components/owner/space-form-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import {
  StatusBadge,
  spaceMeta,
  spaceTypeLabels,
  venueMeta,
} from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PressableCard } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { venuesApi } from "@/lib/api/venues";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";

export default function VenueDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [addingSpace, setAddingSpace] = useState(false);

  const venueQuery = useQuery({
    queryKey: ["venue", id],
    queryFn: () => venuesApi.getOne(id as string),
    enabled: !!id,
  });
  const spacesQuery = useQuery({
    queryKey: ["venue", id, "spaces"],
    queryFn: () => venuesApi.listSpaces(id as string),
    enabled: !!id,
  });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");

  useEffect(() => {
    const v = venueQuery.data;
    if (!v) return;
    setName(v.name);
    setDescription(v.description ?? "");
    setAddress(v.address);
    setCity(v.city);
  }, [venueQuery.data]);

  const update = useMutation({
    mutationFn: () =>
      venuesApi.update(id as string, {
        name: name.trim(),
        description: description.trim(),
        address: address.trim(),
        city: city.trim(),
      }),
    onSuccess: () => {
      toast.success("Local actualizado");
      void queryClient.invalidateQueries({ queryKey: ["venue", id] });
      void queryClient.invalidateQueries({ queryKey: ["venues", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const setStatus = useMutation({
    mutationFn: (status: "ACTIVE" | "INACTIVE") => venuesApi.setStatus(id as string, status),
    onSuccess: () => {
      toast.success("Estado actualizado");
      void queryClient.invalidateQueries({ queryKey: ["venue", id] });
      void queryClient.invalidateQueries({ queryKey: ["venues", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (venueQuery.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Local" back />
        <ScreenLoader />
      </Screen>
    );
  }

  const venue = venueQuery.data;
  if (!venue) {
    return (
      <Screen>
        <ScreenHeader title="Local" back />
        <View className="px-4">
          <EmptyState mood="busca" title="No encontramos este local" />
        </View>
      </Screen>
    );
  }

  const spaces = spacesQuery.data ?? [];
  // Un espacio sin horario nunca aparece en la búsqueda: el dueño tiene que enterarse acá.
  const withoutSchedule = spaces.filter((s) => s._count.availability === 0);
  const canSave = name.trim() && address.trim() && city.trim();

  return (
    <Screen>
      <ScreenHeader
        title={venue.name}
        description={`${venue.address}, ${venue.city}`}
        back
        right={<StatusBadge map={venueMeta} value={venue.status} />}
      />

      <ScreenScroll
        refreshing={venueQuery.isFetching && !venueQuery.isLoading}
        onRefresh={() => {
          void venueQuery.refetch();
          void spacesQuery.refetch();
        }}
      >
        {withoutSchedule.length > 0 ? (
          <Card className="flex-row items-start gap-3 border-warning/40 bg-warning/5 p-4">
            <TriangleAlert size={20} color={colors.warningForeground} style={{ marginTop: 2 }} />
            <View className="min-w-0 flex-1">
              <Text variant="body" className="font-semibold">
                {withoutSchedule.length === 1
                  ? "Un espacio no tiene horarios"
                  : `${withoutSchedule.length} espacios no tienen horarios`}
              </Text>
              <Text variant="label" muted className="mt-0.5">
                Sin horario no aparecen en la búsqueda de los profesionales:{" "}
                {withoutSchedule.map((s) => s.name).join(", ")}.
              </Text>
            </View>
          </Card>
        ) : null}

        <Section
          title="Espacios"
          action={
            <Button size="sm" onPress={() => setAddingSpace(true)}>
              <Plus size={15} color={colors.primaryForeground} />
              <Text variant="label" className="font-semibold text-primary-foreground">
                Nuevo
              </Text>
            </Button>
          }
        >
          {spacesQuery.isLoading ? (
            <CardListSkeleton rows={3} />
          ) : spaces.length === 0 ? (
            <EmptyState
              icon={LayoutGrid}
              title="Todavía no cargaste espacios"
              description="Un espacio es lo que el profesional alquila: un sillón, una camilla, un consultorio."
              action={
                <Button variant="outline" onPress={() => setAddingSpace(true)}>
                  Agregar el primero
                </Button>
              }
            />
          ) : (
            spaces.map((s) => {
              const cover = s.photos.find((p) => p.isPrimary) ?? s.photos[0];
              return (
                <PressableCard
                  key={s.id}
                  onPress={() => router.push(`/(owner)/venue/${id}/space/${s.id}` as never)}
                  className="flex-row items-center gap-3 p-2.5"
                >
                  {cover ? (
                    <Image
                      source={{ uri: cover.url }}
                      style={{ width: 56, height: 56, borderRadius: 10 }}
                      contentFit="cover"
                    />
                  ) : (
                    <View className="size-14 items-center justify-center rounded-[10px] bg-muted">
                      <ImageOff size={16} color={colors.mutedForeground} />
                    </View>
                  )}

                  <View className="min-w-0 flex-1">
                    <View className="flex-row items-center gap-2">
                      <Text variant="body" numberOfLines={1} className="shrink font-semibold">
                        {s.name}
                      </Text>
                      <StatusBadge map={spaceMeta} value={s.status} />
                    </View>
                    <Text variant="label" muted numberOfLines={1}>
                      {spaceTypeLabels[s.spaceType]} · {formatMoney(s.basePriceHour)}/h
                      {s._count.availability === 0 ? " · sin horarios" : ""}
                    </Text>
                    {s.categories.length > 0 ? (
                      <View className="mt-1 flex-row flex-wrap gap-1">
                        {s.categories.map((c) => (
                          <Badge key={c.category.id} tone="info">
                            {c.category.name}
                          </Badge>
                        ))}
                      </View>
                    ) : null}
                  </View>

                  <ChevronRight size={18} color={colors.mutedForeground} />
                </PressableCard>
              );
            })
          )}
        </Section>

        <Section title="Datos del local">
          <Card className="gap-4 p-4">
            <Field label="Nombre">
              <Input value={name} onChangeText={setName} />
            </Field>
            <Field label="Descripción">
              <Textarea
                value={description}
                onChangeText={setDescription}
                maxLength={1000}
                placeholder="Contá cómo es el lugar: luz natural, barrio tranquilo, cerca del centro…"
              />
            </Field>
            <Field label="Dirección">
              <Input value={address} onChangeText={setAddress} />
            </Field>
            <Field label="Ciudad">
              <Input value={city} onChangeText={setCity} />
            </Field>
            <Button loading={update.isPending} disabled={!canSave} onPress={() => update.mutate()}>
              Guardar cambios
            </Button>
          </Card>
        </Section>

        <Button
          variant="outline"
          loading={setStatus.isPending}
          onPress={() => setStatus.mutate(venue.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")}
        >
          {venue.status === "ACTIVE" ? "Desactivar local" : "Activar local"}
        </Button>
        <Text variant="label" muted className="-mt-3">
          Un local inactivo deja de aparecer en la búsqueda. Las reservas ya confirmadas siguen en
          pie.
        </Text>
      </ScreenScroll>

      <SpaceFormSheet
        open={addingSpace}
        onClose={() => setAddingSpace(false)}
        venueId={id as string}
      />
    </Screen>
  );
}
