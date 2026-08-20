import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { ExceptionsList } from "@/components/owner/exceptions-list";
import { SpacePhotosManager } from "@/components/owner/space-photos-manager";
import { SpaceTagsEditor } from "@/components/owner/space-tags-editor";
import { WeeklyAvailabilityEditor } from "@/components/owner/weekly-availability-editor";
import { normalizeMoney } from "@/components/owner/space-editor";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import { spaceTypeLabels } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { spacesApi, venuesApi } from "@/lib/api/venues";
import type { SpaceType } from "@/lib/api/types";

const TYPE_OPTIONS = Object.entries(spaceTypeLabels).map(([value, label]) => ({
  value: value as SpaceType,
  label,
}));

export default function SpaceDetail() {
  const { id: venueId, spaceId } = useLocalSearchParams<{ id: string; spaceId: string }>();
  const queryClient = useQueryClient();

  const spacesQuery = useQuery({
    queryKey: ["venue", venueId, "spaces"],
    queryFn: () => venuesApi.listSpaces(venueId as string),
    enabled: !!venueId,
  });
  const space = spacesQuery.data?.find((s) => s.id === spaceId);

  const [name, setName] = useState("");
  const [spaceType, setSpaceType] = useState<SpaceType>("CHAIR");
  const [price, setPrice] = useState("");
  const [capacity, setCapacity] = useState("1");
  const [autoApprove, setAutoApprove] = useState(true);

  useEffect(() => {
    if (!space) return;
    setName(space.name);
    setSpaceType(space.spaceType);
    setPrice(space.basePriceHour);
    setCapacity(String(space.capacity));
    setAutoApprove(space.autoApprove);
  }, [space]);

  const update = useMutation({
    mutationFn: () =>
      spacesApi.update(spaceId as string, {
        name: name.trim(),
        spaceType,
        capacity: Number(capacity) || 1,
        basePriceHour: normalizeMoney(price),
        autoApprove,
      }),
    onSuccess: () => {
      toast.success("Espacio actualizado");
      void queryClient.invalidateQueries({ queryKey: ["venue", venueId, "spaces"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (spacesQuery.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Espacio" back />
        <ScreenLoader />
      </Screen>
    );
  }

  if (!space) {
    return (
      <Screen>
        <ScreenHeader title="Espacio" back />
        <View className="px-4">
          <EmptyState mood="busca" title="No encontramos este espacio" />
        </View>
      </Screen>
    );
  }

  const priceOk = normalizeMoney(price) !== "";

  return (
    <Screen>
      <ScreenHeader title={space.name} description={spaceTypeLabels[space.spaceType]} back />

      <ScreenScroll
        refreshing={spacesQuery.isFetching && !spacesQuery.isLoading}
        onRefresh={() => void spacesQuery.refetch()}
      >
        <Section title="Datos del espacio">
          <Card className="gap-4 p-4">
            <Field label="Nombre">
              <Input value={name} onChangeText={setName} />
            </Field>

            <View className="flex-row gap-3">
              <View className="flex-1">
                <Field label="Tipo">
                  <Select
                    value={spaceType}
                    onChange={setSpaceType}
                    options={TYPE_OPTIONS}
                    title="Tipo"
                  />
                </Field>
              </View>
              <View className="flex-1">
                <Field label="Precio/hora" error={price && !priceOk ? "Monto inválido" : undefined}>
                  <Input value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
                </Field>
              </View>
            </View>

            <Field label="Capacidad">
              <Input value={capacity} onChangeText={setCapacity} keyboardType="number-pad" />
            </Field>

            <View className="rounded-xl border border-border p-3">
              <Switch
                value={autoApprove}
                onChange={setAutoApprove}
                label="Reserva instantánea"
                hint="El profesional reserva sin esperar tu confirmación."
              />
            </View>

            <Button
              loading={update.isPending}
              disabled={!name.trim() || !priceOk}
              onPress={() => update.mutate()}
            >
              Guardar cambios
            </Button>
          </Card>
        </Section>

        <Section title="Rubros y características">
          <Card className="gap-3 p-4">
            <Text variant="label" muted>
              Definen quién ve este espacio al filtrar y qué se encuentra al llegar.
            </Text>
            <SpaceTagsEditor space={space} venueId={venueId as string} />
          </Card>
        </Section>

        <Section title="Fotos del espacio">
          <Card className="gap-3 p-4">
            <Text variant="label" muted>
              Es lo primero que mira el profesional al buscar dónde alquilar.
            </Text>
            <SpacePhotosManager spaceId={spaceId as string} />
          </Card>
        </Section>

        <Section title="Disponibilidad semanal">
          <Card className="gap-3 p-4">
            <Text variant="label" muted>
              Horarios en los que este espacio se puede reservar.
            </Text>
            <WeeklyAvailabilityEditor spaceId={spaceId as string} />
          </Card>
        </Section>

        <Section title="Excepciones">
          <Card className="gap-3 p-4">
            <Text variant="label" muted>
              Fechas puntuales que rompen el horario habitual.
            </Text>
            <ExceptionsList spaceId={spaceId as string} />
          </Card>
        </Section>
      </ScreenScroll>
    </Screen>
  );
}
