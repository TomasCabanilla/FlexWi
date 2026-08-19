"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ScheduleEditor, defaultSchedule, openSlots } from "@/components/owner/schedule-editor";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { spacesApi, type WeeklySlotInput } from "@/lib/api/venues";

const DAY_COUNT = 7;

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
          : { dayOfWeek, openTime: "09:00", closeTime: "18:00", isAvailable: false, priceMultiplier: 1 };
      }),
    );
  }, [query.data]);

  const mutation = useMutation({
    // Solo mandamos los días abiertos: un día cerrado es la ausencia de la fila, no una fila
    // con isAvailable=false, así el buscador de disponibilidad no tiene que filtrarlos.
    mutationFn: () => spacesApi.setAvailability(spaceId, openSlots(slots)),
    onSuccess: () => {
      toast.success("Horarios guardados");
      queryClient.invalidateQueries({ queryKey: ["space", spaceId, "availability"] });
      queryClient.invalidateQueries({ queryKey: ["venue"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los horarios.")),
  });

  if (query.isLoading) return <Spinner className="my-6" />;

  const invalid = slots.some((s) => s.isAvailable && s.closeTime <= s.openTime);
  const noDays = openSlots(slots).length === 0;

  return (
    <div className="space-y-3">
      <ScheduleEditor slots={slots} onChange={setSlots} />
      {noDays ? (
        <p className="text-[13px] text-muted-foreground">
          Sin ningún día abierto, este espacio no aparece en la búsqueda.
        </p>
      ) : null}
      <Button className="w-full sm:w-auto" disabled={mutation.isPending || invalid} onClick={() => mutation.mutate()}>
        {mutation.isPending ? <Spinner /> : null}
        Guardar horarios
      </Button>
    </div>
  );
}
