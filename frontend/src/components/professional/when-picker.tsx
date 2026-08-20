"use client";

import { CalendarDays, Check, ChevronDown, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface WhenValue {
  /** Día elegido, a medianoche local. */
  day: Date;
  /** Hora de inicio en minutos desde medianoche (ej. 15:30 → 930). */
  startMinutes: number;
  /** Duración del bloque en horas. */
  durationH: number;
}

const DAYS_AHEAD = 14;
const SLOT_STEP_MIN = 30;
const FIRST_SLOT_MIN = 7 * 60;
const LAST_SLOT_MIN = 21 * 60;
const DURATIONS = [1, 2, 3, 4, 6, 8];

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function isSameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

export function minutesToLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Combina día + minutos en un instante local (lo que después se manda como ISO). */
export function whenToRange(v: WhenValue): { start: Date; end: Date } {
  const start = new Date(v.day);
  start.setHours(0, v.startMinutes, 0, 0);
  const end = new Date(start.getTime() + v.durationH * 3600_000);
  return { start, end };
}

/** Ventana en la que la mayoría de los locales están abiertos: fuera de acá no hay nada que mostrar. */
const BUSINESS_OPEN_MIN = 9 * 60;
const BUSINESS_LAST_START_MIN = 18 * 60;

/**
 * Primer valor razonable al abrir la pantalla. Apunta a horario comercial: si arrancáramos
 * en el próximo slot libre (ej. 07:00 de madrugada) la búsqueda daría 0 resultados y
 * parecería que no hay espacios, cuando en realidad los locales todavía no abrieron.
 */
export function defaultWhen(): WhenValue {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Próximo slot de 30' con al menos 1 h de anticipación.
  const nextSlot = Math.ceil((nowMin + 60) / SLOT_STEP_MIN) * SLOT_STEP_MIN;

  if (nextSlot < BUSINESS_OPEN_MIN) {
    // Muy temprano (o de madrugada): hoy a las 10.
    return { day: startOfDay(now), startMinutes: 10 * 60, durationH: 2 };
  }
  if (nextSlot <= BUSINESS_LAST_START_MIN) {
    return { day: startOfDay(now), startMinutes: nextSlot, durationH: 2 };
  }
  // Ya cerró por hoy: mañana a las 10.
  const tomorrow = startOfDay(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return { day: tomorrow, startMinutes: 10 * 60, durationH: 2 };
}

function dayLabel(d: Date, today: Date): { top: string; bottom: string } {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(today).getTime()) / 86_400_000);
  if (diff === 0) return { top: "Hoy", bottom: `${d.getDate()} ${MONTHS[d.getMonth()]}` };
  if (diff === 1) return { top: "Mañana", bottom: `${d.getDate()} ${MONTHS[d.getMonth()]}` };
  return { top: WEEKDAYS[d.getDay()], bottom: `${d.getDate()} ${MONTHS[d.getMonth()]}` };
}

/**
 * Selector de "cuándo" para alquilar un espacio. Reemplaza dos `datetime-local` crudos
 * (donde era fácil elegir un fin anterior al inicio y los pickers nativos son incómodos en
 * mobile) por: día → hora de inicio → duración. Por construcción no se puede armar un
 * rango inválido, y siempre se ve el bloque resultante.
 */
export function WhenPicker({ value, onChange }: { value: WhenValue; onChange: (v: WhenValue) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WhenValue>(value);
  const today = useMemo(() => new Date(), []);

  const days = useMemo(() => {
    const base = startOfDay(new Date());
    return Array.from({ length: DAYS_AHEAD }, (_, i) => {
      const d = new Date(base);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, []);

  const slots = useMemo(() => {
    const out: number[] = [];
    for (let m = FIRST_SLOT_MIN; m <= LAST_SLOT_MIN; m += SLOT_STEP_MIN) out.push(m);
    return out;
  }, []);

  // Si el día elegido es hoy, no ofrecemos horarios ya pasados.
  const minMinutesForDay = (day: Date): number => {
    if (!isSameDay(day, today)) return 0;
    const nowMin = today.getHours() * 60 + today.getMinutes();
    return Math.ceil((nowMin + 30) / SLOT_STEP_MIN) * SLOT_STEP_MIN;
  };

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

  function apply() {
    onChange(draft);
    setOpen(false);
  }

  const draftMin = minMinutesForDay(draft.day);
  const draftEnd = draft.startMinutes + draft.durationH * 60;

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/50"
      >
        <CalendarDays className="size-[18px] shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Cuándo lo necesitás
          </span>
          <span className="block truncate text-[15px] font-medium">{summary}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto rounded-t-3xl p-0">
          <SheetTitle className="px-5 pb-1 pt-5 text-left text-lg">¿Cuándo necesitás el espacio?</SheetTitle>
          <p className="px-5 pb-4 text-[13px] text-muted-foreground">
            Elegí el día, a qué hora arrancás y cuánto lo vas a usar.
          </p>

          {/* Día */}
          <div className="px-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Día</p>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
              {days.map((d) => {
                const active = isSameDay(d, draft.day);
                const l = dayLabel(d, today);
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    onClick={() => pickDay(d)}
                    className={cn(
                      "flex min-w-[72px] shrink-0 flex-col items-center rounded-2xl border px-3 py-2.5 transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    <span className="text-[11px] font-medium opacity-70">{l.top}</span>
                    <span className="text-[15px] font-semibold">{l.bottom}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hora de inicio */}
          <div className="mt-5 px-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Hora de inicio
            </p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {slots.map((m) => {
                const disabled = m < draftMin;
                const active = m === draft.startMinutes;
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabled}
                    onClick={() => setDraft((p) => ({ ...p, startMinutes: m }))}
                    className={cn(
                      "rounded-xl border py-2 text-[13px] font-medium transition-colors",
                      disabled && "cursor-not-allowed opacity-30",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    {minutesToLabel(m)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duración */}
          <div className="mt-5 px-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Duración
            </p>
            <div className="flex flex-wrap gap-2">
              {DURATIONS.map((h) => {
                const active = h === draft.durationH;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, durationH: h }))}
                    className={cn(
                      "min-w-[64px] rounded-xl border py-2 text-[13px] font-medium transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    {h} h
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resumen + confirmar */}
          <div className="pb-safe sticky bottom-0 mt-6 border-t border-border bg-background px-5 py-4">
            <div className="mb-3 flex items-center gap-2 text-[13px]">
              <Clock className="size-4 text-primary" />
              <span className="font-medium">
                {dayLabel(draft.day, today).top} {dayLabel(draft.day, today).bottom} ·{" "}
                {minutesToLabel(draft.startMinutes)} a {minutesToLabel(draftEnd)}
              </span>
              <span className="text-muted-foreground">({draft.durationH} h)</span>
            </div>
            <Button size="lg" className="w-full rounded-xl" onClick={apply}>
              <Check className="size-4" /> Ver espacios disponibles
            </Button>
          </div>
        </SheetContent>
      </Sheet>

    </>
  );
}
