import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { ScheduleEditor, defaultSchedule, openSlots } from "@/components/shared/schedule-editor";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { spacesApi, type WeeklySlotInput } from "@/lib/api/venues";
import { colors } from "@/lib/theme";

const DAY_COUNT = 7;

/** Disponibilidad semanal de UN espacio ya creado. */
export function WeeklyAvailabilityEditor({ spaceId }: { spaceId: string }) {
  const queryClient = useQueryClient();
  const [slots, setSlots] = useState<WeeklySlotInput[]>(defaultSchedule());

  const query = useQuery({
    queryKey: ["space", spaceId, "availability"],
    queryFn: () => spacesApi.getAvailability(spaceId),
  });

  useEffect(() => {
    if (!query.data) return;
    const byDay = new Map(query.data.weekly.map((w) => [w.dayOfWeek, w]));
    setSlots(
      Array.from({ length: DAY_COUNT }, (_, dayOfWeek) => {
        const existing = byDay.get(dayOfWeek);
        return existing
          ? {
              dayOfWeek,
              openTime: existing.openTime,
              closeTime: existing.closeTime,
              isAvailable: existing.isAvailable,
              priceMultiplier: Number(existing.priceMultiplier),
            }
          : {
              dayOfWeek,
              openTime: "09:00",
              closeTime: "18:00",
              isAvailable: false,
              priceMultiplier: 1,
            };
      }),
    );
  }, [query.data]);

  const save = useMutation({
    // Solo mandamos los días abiertos: un día cerrado es la ausencia de la fila, no una fila
    // con isAvailable=false, así el buscador de disponibilidad no tiene que filtrarlos.
    mutationFn: () => spacesApi.setAvailability(spaceId, openSlots(slots)),
    onSuccess: () => {
      toast.success("Horarios guardados");
      void queryClient.invalidateQueries({ queryKey: ["space", spaceId, "availability"] });
      void queryClient.invalidateQueries({ queryKey: ["venue"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los horarios.")),
  });

  if (query.isLoading) return <ActivityIndicator color={colors.primary} className="my-6" />;

  const invalid = slots.some((s) => s.isAvailable && s.closeTime <= s.openTime);
  const noDays = openSlots(slots).length === 0;

  return (
    <View className="gap-3">
      <ScheduleEditor slots={slots} onChange={setSlots} />
      {noDays ? (
        <Text variant="label" muted>
          Sin ningún día abierto, este espacio no aparece en la búsqueda.
        </Text>
      ) : null}
      <Button loading={save.isPending} disabled={invalid} onPress={() => save.mutate()}>
        Guardar horarios
      </Button>
    </View>
  );
}
