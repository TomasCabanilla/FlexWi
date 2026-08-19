import { Check } from "lucide-react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Los tres pasos de una reserva, para que el cliente entienda por qué su turno dice
 * "Falta el lugar" y no "Confirmado".
 *
 * En FlexWi el profesional no tiene local fijo: alquila el espacio por bloque. Por eso
 * primero se pide el horario, después el profesional elige dónde, y recién ahí se confirma.
 * Sin este contexto el estado inicial se lee como si la reserva no hubiera funcionado.
 */
const STEPS = [
  { key: "REQUESTED", label: "Pediste el turno" },
  { key: "LOCATION_PROPOSED", label: "Te proponen el lugar" },
  { key: "CONFIRMED", label: "Confirmado" },
] as const;

export function BookingSteps({
  current,
}: {
  current: "REQUESTED" | "LOCATION_PROPOSED" | "CONFIRMED";
}) {
  const index = STEPS.findIndex((s) => s.key === current);

  return (
    <View className="flex-row items-start gap-1.5">
      {STEPS.map((step, i) => {
        const done = i < index;
        const active = i === index;
        return (
          <View key={step.key} className="min-w-0 flex-1 gap-1.5">
            <View className={cn("h-1 rounded-full", done || active ? "bg-primary" : "bg-border")} />
            <View className="flex-row items-start gap-1">
              {done ? <Check size={11} color={colors.primary} style={{ marginTop: 2 }} /> : null}
              <Text
                className={cn(
                  "flex-1 text-[11px] leading-[14px]",
                  active ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {step.label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
