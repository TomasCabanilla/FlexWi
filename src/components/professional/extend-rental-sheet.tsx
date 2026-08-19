import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";
import { formatMoney, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Extender es "un rato más", no "elegir una fecha": ofrecemos incrementos, no un calendario. */
const INCREMENTS_MIN = [30, 60, 90, 120, 180];

export function ExtendRentalSheet({
  open,
  onClose,
  bookingId,
  currentEnd,
  pricePerHour,
}: {
  open: boolean;
  onClose: () => void;
  bookingId: string;
  currentEnd: string;
  pricePerHour?: string;
}) {
  const [extraMin, setExtraMin] = useState(60);
  const queryClient = useQueryClient();

  const newEnd = new Date(new Date(currentEnd).getTime() + extraMin * 60_000);
  const extraCost = pricePerHour ? Number(pricePerHour) * (extraMin / 60) : null;

  const mutation = useMutation({
    mutationFn: () => rentalsApi.extend(bookingId, newEnd.toISOString()),
    onSuccess: () => {
      toast.success("Bloque extendido");
      void queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos extender el bloque.")),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Extender el bloque"
      description={`Termina a las ${formatTime(currentEnd)} · elegí cuánto más lo necesitás`}
      footer={
        <Button size="lg" loading={mutation.isPending} onPress={() => mutation.mutate()}>
          Confirmar extensión
        </Button>
      }
    >
      <View className="gap-4 pt-1">
        <View className="flex-row flex-wrap gap-2">
          {INCREMENTS_MIN.map((m) => (
            <Pressable
              key={m}
              onPress={() => setExtraMin(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: extraMin === m }}
              className={cn(
                "h-11 w-[30%] items-center justify-center rounded-xl border",
                extraMin === m ? "border-foreground bg-foreground" : "border-border bg-card",
              )}
            >
              <Text
                variant="label"
                className={cn("font-medium", extraMin === m && "text-background")}
              >
                +{m < 60 ? `${m} min` : `${m / 60} h`}
              </Text>
            </Pressable>
          ))}
        </View>

        <View className="gap-0.5 rounded-xl bg-muted px-3.5 py-3">
          <Text variant="label">
            Nuevo fin:{" "}
            <Text variant="label" className="font-bold">
              {formatTime(newEnd)}
            </Text>
          </Text>
          {extraCost !== null ? (
            <Text variant="label" muted>
              Costo extra aproximado:{" "}
              <Text variant="label" className="font-semibold">
                {formatMoney(extraCost)}
              </Text>
            </Text>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}
