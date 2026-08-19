import { Copy } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { TimeField } from "@/components/ui/time-field";
import { WEEKDAYS_LONG, WEEKDAYS_SHORT } from "@/lib/datetime";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { WeeklySlotInput } from "@/lib/api/venues";

/** Lun–Vie 9 a 18: el caso más común de un local de barrio. */
export function defaultSchedule(): WeeklySlotInput[] {
  return WEEKDAYS_LONG.map((_, dayOfWeek) => ({
    dayOfWeek,
    openTime: "09:00",
    closeTime: "18:00",
    isAvailable: dayOfWeek >= 1 && dayOfWeek <= 5,
    priceMultiplier: 1,
  }));
}

/** Solo los días abiertos son los que se mandan al backend. */
export function openSlots(slots: WeeklySlotInput[]): WeeklySlotInput[] {
  return slots.filter((s) => s.isAvailable);
}

/** "Lun a Vie 09:00–18:00" o "3 días" — resumen corto para las tarjetas. */
export function describeSchedule(slots: WeeklySlotInput[]): string {
  const open = openSlots(slots);
  if (open.length === 0) return "Sin días abiertos";
  const sameHours = open.every(
    (s) => s.openTime === open[0].openTime && s.closeTime === open[0].closeTime,
  );
  const days = open.map((s) => s.dayOfWeek).sort((a, b) => a - b);
  const consecutive = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  const range =
    consecutive && days.length > 1
      ? `${WEEKDAYS_SHORT[days[0]]} a ${WEEKDAYS_SHORT[days[days.length - 1]]}`
      : days.map((d) => WEEKDAYS_SHORT[d]).join(", ");
  return sameHours
    ? `${range} · ${open[0].openTime}–${open[0].closeTime}`
    : `${range} · horarios variados`;
}

/**
 * Editor de horario semanal, controlado (no toca la API).
 *
 * Una fila por día, apilada: a 375px un grid de columnas fijas dejaba los campos de hora
 * cortados. Los horarios se eligen con `TimeField`, así que no hay forma de tipear "25:00".
 * El "A todos" existe porque cargar siete días a mano es la parte más tediosa del alta.
 */
export function ScheduleEditor({
  slots,
  onChange,
}: {
  slots: WeeklySlotInput[];
  onChange: (slots: WeeklySlotInput[]) => void;
}) {
  function update(dayOfWeek: number, patch: Partial<WeeklySlotInput>) {
    onChange(slots.map((s) => (s.dayOfWeek === dayOfWeek ? { ...s, ...patch } : s)));
  }

  /** Copia el horario de este día a todos los demás días abiertos. */
  function applyToAll(dayOfWeek: number) {
    const source = slots.find((s) => s.dayOfWeek === dayOfWeek);
    if (!source) return;
    onChange(
      slots.map((s) =>
        s.isAvailable ? { ...s, openTime: source.openTime, closeTime: source.closeTime } : s,
      ),
    );
  }

  const firstOpen = slots.find((s) => s.isAvailable);

  return (
    <View className="gap-2">
      {slots.map((slot) => {
        const invalid = !!slot.isAvailable && slot.closeTime <= slot.openTime;
        return (
          <View
            key={slot.dayOfWeek}
            className={cn(
              "rounded-xl border bg-card p-3",
              invalid ? "border-destructive/50" : "border-border",
              !slot.isAvailable && "bg-muted/40",
            )}
          >
            <Switch
              value={!!slot.isAvailable}
              onChange={(v) => update(slot.dayOfWeek, { isAvailable: v })}
              label={WEEKDAYS_LONG[slot.dayOfWeek]}
              hint={slot.isAvailable ? "Abierto" : "Cerrado"}
            />

            {slot.isAvailable ? (
              <View className="mt-2 flex-row items-center gap-2">
                <TimeField
                  value={slot.openTime}
                  onChange={(v) => update(slot.dayOfWeek, { openTime: v })}
                  label={`Apertura ${WEEKDAYS_LONG[slot.dayOfWeek]}`}
                  className="flex-1"
                />
                <Text variant="body" muted>
                  –
                </Text>
                <TimeField
                  value={slot.closeTime}
                  onChange={(v) => update(slot.dayOfWeek, { closeTime: v })}
                  label={`Cierre ${WEEKDAYS_LONG[slot.dayOfWeek]}`}
                  className="flex-1"
                />
                {firstOpen?.dayOfWeek === slot.dayOfWeek && openSlots(slots).length > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => applyToAll(slot.dayOfWeek)}
                    accessibilityLabel="Copiar este horario a todos los días abiertos"
                    hitSlop={6}
                    className="h-11 flex-row items-center gap-1 rounded-lg px-2"
                  >
                    <Copy size={14} color={colors.primary} />
                    <Text variant="label" className="font-semibold text-primary">
                      A todos
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {invalid ? (
              <Text variant="label" className="mt-2 font-medium text-destructive">
                El cierre tiene que ser posterior a la apertura.
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
