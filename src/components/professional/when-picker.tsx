import { CalendarDays, Check, ChevronDown, Clock } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { DayStrip } from "@/components/ui/day-strip";
import { Sheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { dayLabel, isSameDay, minutesToLabel, startOfDay } from "@/lib/datetime";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export interface WhenValue {
  /** Día elegido, a medianoche local. */
  day: Date;
  /** Hora de inicio en minutos desde medianoche (ej. 15:30 → 930). */
  startMinutes: number;
  /** Duración del bloque en horas. */
  durationH: number;
}

const SLOT_STEP_MIN = 30;
const FIRST_SLOT_MIN = 7 * 60;
const LAST_SLOT_MIN = 21 * 60;
const DURATIONS = [1, 2, 3, 4, 6, 8];

/** Ventana en la que la mayoría de los locales están abiertos. */
const BUSINESS_OPEN_MIN = 9 * 60;
const BUSINESS_LAST_START_MIN = 18 * 60;

/** Combina día + minutos en un instante local (lo que después se manda como ISO). */
export function whenToRange(v: WhenValue): { start: Date; end: Date } {
  const start = startOfDay(v.day);
  start.setMinutes(v.startMinutes);
  const end = new Date(start.getTime() + v.durationH * 3600_000);
  return { start, end };
}

/**
 * Primer valor razonable al abrir la pantalla. Apunta a horario comercial: si arrancáramos
 * en el próximo slot libre (ej. 07:00 de madrugada) la búsqueda daría 0 resultados y
 * parecería que no hay espacios, cuando en realidad los locales todavía no abrieron.
 */
export function defaultWhen(): WhenValue {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nextSlot = Math.ceil((nowMin + 60) / SLOT_STEP_MIN) * SLOT_STEP_MIN;

  if (nextSlot < BUSINESS_OPEN_MIN) {
    return { day: startOfDay(now), startMinutes: 10 * 60, durationH: 2 };
  }
  if (nextSlot <= BUSINESS_LAST_START_MIN) {
    return { day: startOfDay(now), startMinutes: nextSlot, durationH: 2 };
  }
  const tomorrow = startOfDay(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return { day: tomorrow, startMinutes: 10 * 60, durationH: 2 };
}

export { minutesToLabel };

/**
 * Selector de "cuándo" para alquilar un espacio: día → hora de inicio → duración.
 *
 * Por construcción no se puede armar un rango inválido (un fin anterior al inicio), que era
 * el problema de tener dos campos de fecha sueltos. Y siempre se ve el bloque resultante
 * antes de confirmar.
 */
export function WhenPicker({
  value,
  onChange,
}: {
  value: WhenValue;
  onChange: (v: WhenValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WhenValue>(value);
  const today = new Date();

  const slots: number[] = [];
  for (let m = FIRST_SLOT_MIN; m <= LAST_SLOT_MIN; m += SLOT_STEP_MIN) slots.push(m);

  // Si el día elegido es hoy, no ofrecemos horarios ya pasados.
  function minMinutesForDay(day: Date): number {
    if (!isSameDay(day, today)) return 0;
    const nowMin = today.getHours() * 60 + today.getMinutes();
    return Math.ceil((nowMin + 30) / SLOT_STEP_MIN) * SLOT_STEP_MIN;
  }

  const summary = `${dayLabel(value.day, today).top} · ${minutesToLabel(value.startMinutes)}–${minutesToLabel(
    value.startMinutes + value.durationH * 60,
  )}`;

  function openSheet() {
    setDraft(value);
    setOpen(true);
  }

  function pickDay(d: Date) {
    const min = minMinutesForDay(d);
    setDraft((prev) => ({ ...prev, day: d, startMinutes: Math.max(prev.startMinutes, min) }));
  }

  const draftMin = minMinutesForDay(draft.day);
  const draftEnd = draft.startMinutes + draft.durationH * 60;
  const draftLabel = dayLabel(draft.day, today);

  return (
    <>
      <Pressable
        onPress={openSheet}
        accessibilityRole="button"
        className="flex-row items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"
        style={({ pressed }) => (pressed ? { opacity: 0.9 } : null)}
      >
        <CalendarDays size={18} color={colors.primary} />
        <View className="min-w-0 flex-1">
          <Text variant="caption">Cuándo lo necesitás</Text>
          <Text variant="body" numberOfLines={1} className="font-medium">
            {summary}
          </Text>
        </View>
        <ChevronDown size={16} color={colors.mutedForeground} />
      </Pressable>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="¿Cuándo necesitás el espacio?"
        description="Elegí el día, a qué hora arrancás y cuánto lo vas a usar."
        footer={
          <>
            <View className="flex-row items-center gap-2">
              <Clock size={15} color={colors.primary} />
              <Text variant="label" className="flex-1 font-medium">
                {draftLabel.top} {draftLabel.bottom} · {minutesToLabel(draft.startMinutes)} a{" "}
                {minutesToLabel(draftEnd)}
              </Text>
              <Text variant="label" muted>
                ({draft.durationH} h)
              </Text>
            </View>
            <Button
              size="lg"
              onPress={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              <Check size={16} color={colors.primaryForeground} />
              <Text variant="label" className="font-semibold text-primary-foreground">
                Ver espacios disponibles
              </Text>
            </Button>
          </>
        }
      >
        <View className="gap-5 pt-1">
          <View className="gap-2">
            <Text variant="caption">Día</Text>
            <View className="-mx-5 px-1">
              <DayStrip value={draft.day} onChange={pickDay} days={14} className="mx-0" />
            </View>
          </View>

          <View className="gap-2">
            <Text variant="caption">Hora de inicio</Text>
            <View className="flex-row flex-wrap gap-2">
              {slots.map((m) => {
                const disabled = m < draftMin;
                const active = m === draft.startMinutes;
                return (
                  <Pressable
                    key={m}
                    disabled={disabled}
                    onPress={() => setDraft((p) => ({ ...p, startMinutes: m }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled }}
                    className={cn(
                      "h-11 w-[22%] items-center justify-center rounded-xl border",
                      disabled && "opacity-30",
                      active ? "border-foreground bg-foreground" : "border-border bg-card",
                    )}
                  >
                    <Text
                      variant="label"
                      className={cn("font-medium tabular-nums", active && "text-background")}
                    >
                      {minutesToLabel(m)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View className="gap-2">
            <Text variant="caption">Duración</Text>
            <View className="flex-row flex-wrap gap-2">
              {DURATIONS.map((h) => {
                const active = h === draft.durationH;
                return (
                  <Pressable
                    key={h}
                    onPress={() => setDraft((p) => ({ ...p, durationH: h }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    className={cn(
                      "h-11 w-[30%] items-center justify-center rounded-xl border",
                      active ? "border-foreground bg-foreground" : "border-border bg-card",
                    )}
                  >
                    <Text
                      variant="label"
                      className={cn("font-medium", active && "text-background")}
                    >
                      {h} h
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Sheet>
    </>
  );
}
