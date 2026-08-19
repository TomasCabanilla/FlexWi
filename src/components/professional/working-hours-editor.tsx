import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { ScheduleEditor, defaultSchedule, openSlots } from "@/components/shared/schedule-editor";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { colors } from "@/lib/theme";
import type { WeeklySlotInput } from "@/lib/api/venues";

const DAY_COUNT = 7;

/**
 * Horario de atención del profesional. Es lo que ve el cliente al elegir turno: si acá no
 * hay nada cargado, el cliente no puede reservar ningún horario.
 *
 * Reusa el editor del dueño (mismo modelo día/apertura/cierre) para que las dos pantallas
 * de horarios de la app se manejen igual.
 */
export function WorkingHoursEditor() {
  const queryClient = useQueryClient();
  const [slots, setSlots] = useState<WeeklySlotInput[]>(defaultSchedule());

  const query = useQuery({
    queryKey: ["professional", "availability"],
    queryFn: () => professionalsApi.myAvailability(),
  });

  useEffect(() => {
    if (!query.data) return;
    const byDay = new Map(query.data.map((w) => [w.dayOfWeek, w]));
    setSlots(
      Array.from({ length: DAY_COUNT }, (_, dayOfWeek) => {
        const e = byDay.get(dayOfWeek);
        return e
          ? {
              dayOfWeek,
              openTime: e.startTime,
              closeTime: e.endTime,
              isAvailable: true,
              priceMultiplier: 1,
            }
          : {
              dayOfWeek,
              openTime: "09:00",
              closeTime: "19:00",
              isAvailable: false,
              priceMultiplier: 1,
            };
      }),
    );
  }, [query.data]);

  const mutation = useMutation({
    mutationFn: () =>
      professionalsApi.setMyAvailability(
        openSlots(slots).map((s) => ({
          dayOfWeek: s.dayOfWeek,
          startTime: s.openTime,
          endTime: s.closeTime,
        })),
      ),
    onSuccess: () => {
      toast.success("Horarios guardados");
      void queryClient.invalidateQueries({ queryKey: ["professional", "availability"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los horarios.")),
  });

  if (query.isLoading) return <ActivityIndicator color={colors.primary} className="my-6" />;

  const invalid = slots.some((s) => s.isAvailable && s.closeTime <= s.openTime);
  const sinDias = openSlots(slots).length === 0;

  return (
    <View className="gap-3">
      {sinDias ? (
        <View className="rounded-xl border border-warning/40 bg-warning/5 px-3.5 py-3">
          <Text variant="label">
            <Text variant="label" className="font-bold">
              Nadie puede reservarte turno.
            </Text>{" "}
            Marcá al menos un día para que aparezcan horarios disponibles en tu perfil.
          </Text>
        </View>
      ) : null}

      <ScheduleEditor slots={slots} onChange={setSlots} />

      <Button loading={mutation.isPending} disabled={invalid} onPress={() => mutation.mutate()}>
        Guardar horarios
      </Button>
    </View>
  );
}
