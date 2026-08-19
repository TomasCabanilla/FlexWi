import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { spacesApi } from "@/lib/api/venues";
import { toDateKey } from "@/lib/datetime";
import { formatDate } from "@/lib/format";

/**
 * Excepciones de calendario: fechas puntuales que rompen el horario habitual (un feriado
 * cerrado, un domingo abierto). El backend las cruza con la disponibilidad semanal.
 */
export function ExceptionsList({ spaceId }: { spaceId: string }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState<Date | null>(null);
  const [isAvailable, setIsAvailable] = useState(false);
  const [reason, setReason] = useState("");

  const query = useQuery({
    queryKey: ["space", spaceId, "availability"],
    queryFn: () => spacesApi.getAvailability(spaceId),
  });

  const add = useMutation({
    mutationFn: () =>
      spacesApi.addException(spaceId, {
        exceptionDate: toDateKey(date as Date),
        isAvailable,
        reason: reason.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Excepción agregada");
      setDate(null);
      setReason("");
      void queryClient.invalidateQueries({ queryKey: ["space", spaceId, "availability"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos agregar la excepción.")),
  });

  const exceptions = query.data?.exceptions ?? [];

  return (
    <View className="gap-4">
      <View className="gap-3">
        <Field label="Fecha">
          <DateField
            value={date}
            onChange={setDate}
            minDate={new Date()}
            title="Fecha de la excepción"
          />
        </Field>

        <Field label="Motivo (opcional)">
          <Input value={reason} onChangeText={setReason} placeholder="Feriado, mantenimiento…" />
        </Field>

        <Switch
          value={isAvailable}
          onChange={setIsAvailable}
          label={isAvailable ? "Abierto ese día" : "Cerrado ese día"}
          hint="Marcá si ese día abrís fuera del horario habitual."
        />

        <Button loading={add.isPending} disabled={!date} onPress={() => add.mutate()}>
          Agregar excepción
        </Button>
      </View>

      {exceptions.length === 0 ? (
        <Text variant="label" muted>
          Sin excepciones cargadas.
        </Text>
      ) : (
        <View className="gap-1.5">
          {exceptions.map((e) => (
            <View
              key={e.id}
              className="flex-row items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5"
            >
              <Text variant="label" className="flex-1">
                {formatDate(e.exceptionDate)}
                {e.reason ? ` · ${e.reason}` : ""}
              </Text>
              <Text
                variant="label"
                className={
                  e.isAvailable ? "font-semibold text-success" : "font-semibold text-destructive"
                }
              >
                {e.isAvailable ? "Abierto" : "Cerrado"}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
