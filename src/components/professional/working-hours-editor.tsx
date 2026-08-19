"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ScheduleEditor, defaultSchedule, openSlots } from "@/components/owner/schedule-editor";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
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
          ? { dayOfWeek, openTime: e.startTime, closeTime: e.endTime, isAvailable: true, priceMultiplier: 1 }
          : { dayOfWeek, openTime: "09:00", closeTime: "19:00", isAvailable: false, priceMultiplier: 1 };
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
      queryClient.invalidateQueries({ queryKey: ["professional", "availability"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los horarios.")),
  });

  if (query.isLoading) return <Spinner className="my-6" />;

  const invalid = slots.some((s) => s.isAvailable && s.closeTime <= s.openTime);
  const sinDias = openSlots(slots).length === 0;

  return (
    <div className="space-y-3">
      {sinDias ? (
        <p className="rounded-xl border border-warning/40 bg-warning/5 px-3.5 py-3 text-[13px]">
          <span className="font-semibold">Nadie puede reservarte turno.</span> Marcá al menos un día
          para que aparezcan horarios disponibles en tu perfil.
        </p>
      ) : null}

      <ScheduleEditor slots={slots} onChange={setSlots} />

      <Button
        className="w-full sm:w-auto"
        disabled={mutation.isPending || invalid}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? <Spinner /> : null}
        Guardar horarios
      </Button>
    </div>
  );
}
