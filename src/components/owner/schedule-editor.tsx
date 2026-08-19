"use client";

import { Copy } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { WeeklySlotInput } from "@/lib/api/venues";
import { cn } from "@/lib/utils";

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/** Lun–Vie 9 a 18: el caso más común de un local de barrio. */
export function defaultSchedule(): WeeklySlotInput[] {
  return DAYS.map((_, dayOfWeek) => ({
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
  const sameHours = open.every((s) => s.openTime === open[0].openTime && s.closeTime === open[0].closeTime);
  const days = open.map((s) => s.dayOfWeek).sort((a, b) => a - b);
  const consecutive = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  const range =
    consecutive && days.length > 1
      ? `${SHORT[days[0]]} a ${SHORT[days[days.length - 1]]}`
      : days.map((d) => SHORT[d]).join(", ");
  return sameHours ? `${range} · ${open[0].openTime}–${open[0].closeTime}` : `${range} · horarios variados`;
}

/**
 * Editor de horario semanal, controlado (no toca la API).
 *
 * Una fila por día que se apila en mobile en vez del grid de 5 columnas fijas que usaba el
 * editor viejo: a 375px ese grid se desbordaba y los inputs de hora quedaban cortados.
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
    <div className="space-y-2">
      {slots.map((slot) => {
        const invalid = slot.isAvailable && slot.closeTime <= slot.openTime;
        return (
          <div
            key={slot.dayOfWeek}
            className={cn(
              "rounded-xl border bg-card p-3 transition-colors",
              invalid ? "border-destructive/50" : "border-border",
              !slot.isAvailable && "bg-muted/30",
            )}
          >
            <label className="flex min-h-9 items-center justify-between gap-3">
              <span className={cn("text-[14px] font-medium", !slot.isAvailable && "text-muted-foreground")}>
                {DAYS[slot.dayOfWeek]}
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[12px] text-muted-foreground">
                  {slot.isAvailable ? "Abierto" : "Cerrado"}
                </span>
                <Switch
                  checked={slot.isAvailable}
                  onCheckedChange={(v) => update(slot.dayOfWeek, { isAvailable: !!v })}
                />
              </span>
            </label>

            {slot.isAvailable ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  aria-label={`Apertura ${DAYS[slot.dayOfWeek]}`}
                  value={slot.openTime}
                  onChange={(e) => update(slot.dayOfWeek, { openTime: e.target.value })}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-[15px] tabular-nums outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span aria-hidden className="text-muted-foreground">
                  –
                </span>
                <input
                  type="time"
                  aria-label={`Cierre ${DAYS[slot.dayOfWeek]}`}
                  value={slot.closeTime}
                  onChange={(e) => update(slot.dayOfWeek, { closeTime: e.target.value })}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-[15px] tabular-nums outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring"
                />
                {firstOpen?.dayOfWeek === slot.dayOfWeek && openSlots(slots).length > 1 ? (
                  <button
                    type="button"
                    onClick={() => applyToAll(slot.dayOfWeek)}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-primary transition-colors hover:bg-muted"
                  >
                    <Copy className="size-3.5" /> A todos
                  </button>
                ) : null}
              </div>
            ) : null}

            {invalid ? (
              <p className="mt-2 text-[12px] font-medium text-destructive">
                El cierre tiene que ser posterior a la apertura.
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
