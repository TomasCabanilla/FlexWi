"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Clock, LocateFixed, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { appointmentsApi } from "@/lib/api/appointments";
import { professionalsApi } from "@/lib/api/professionals";
import { formatMoney } from "@/lib/format";
import { useAuth } from "@/lib/auth/auth-context";
import { useGeolocation } from "@/lib/use-geolocation";
import { cn } from "@/lib/utils";

interface ServiceOption {
  id: string;
  name: string;
  durationMin: number;
  price: string;
}

/** Cuántos días hacia adelante se pueden reservar. */
const DAYS_AHEAD = 21;

const DAY_SHORT = new Intl.DateTimeFormat("es-AR", { weekday: "short" });
const DAY_NUM = new Intl.DateTimeFormat("es-AR", { day: "numeric" });
const MONTH_SHORT = new Intl.DateTimeFormat("es-AR", { month: "short" });
const HOUR = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** YYYY-MM-DD en hora local (no UTC: si no, después de las 21 h saltaba al día siguiente). */
function toLocalISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dayLabel(d: Date, today: Date): string {
  if (d.getTime() === today.getTime()) return "Hoy";
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.getTime() === tomorrow.getTime()) return "Mañana";
  return `${DAY_SHORT.format(d).replace(".", "")} ${DAY_NUM.format(d)}`;
}

/**
 * Reserva de turno del cliente.
 *
 * Antes era un `datetime-local` libre + lat/lng tipeados a mano: se podía pedir turno a las
 * 00:02 de un domingo y el profesional recibía una solicitud imposible. Ahora sólo se
 * ofrecen horarios que el profesional realmente atiende y que no estén ya tomados, y la
 * ubicación sale del navegador.
 */
export function BookAppointmentDialog({
  professionalId,
  professionalSlug,
  services,
  trigger,
}: {
  professionalId: string;
  professionalSlug: string;
  services: ServiceOption[];
  trigger?: React.ReactNode;
}) {
  const { isAuthenticated, hasApprovedRole } = useAuth();
  const router = useRouter();
  const { status: geoStatus, coords, request: requestGeo } = useGeolocation();

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const today = useMemo(() => startOfDay(new Date()), []);
  const [day, setDay] = useState<Date>(today);
  const [slot, setSlot] = useState<string | null>(null);

  const chosen = services.filter((s) => selected.includes(s.id));
  const totalMin = chosen.reduce((acc, s) => acc + s.durationMin, 0);
  const totalPrice = chosen.reduce((acc, s) => acc + Number(s.price), 0);

  const days = useMemo(
    () =>
      Array.from({ length: DAYS_AHEAD }, (_, i) => {
        const d = new Date(today);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [today],
  );

  const slotsQuery = useQuery({
    queryKey: ["slots", professionalSlug, toLocalISODate(day), totalMin],
    queryFn: () => professionalsApi.availableSlots(professionalSlug, toLocalISODate(day), totalMin),
    // Sin servicios elegidos no sabemos cuánto dura el turno, así que no hay nada que pedir.
    enabled: open && totalMin > 0,
  });

  // Si cambian los servicios o el día, el horario elegido deja de ser válido.
  useEffect(() => {
    setSlot(null);
  }, [day, totalMin]);

  const mutation = useMutation({
    mutationFn: () =>
      appointmentsApi.request({
        professionalId,
        serviceIds: selected,
        startDatetime: slot as string,
        clientRefLatitude: coords.lat,
        clientRefLongitude: coords.lng,
      }),
    onSuccess: (appt) => {
      toast.success("¡Listo! Le avisamos al profesional.");
      setOpen(false);
      router.push(`/client/appointments/${appt.id}`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear la solicitud.")),
  });

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleOpenChange(next: boolean) {
    if (next && !isAuthenticated) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    if (next && !hasApprovedRole("CLIENT")) {
      toast.error("Necesitás una cuenta de cliente para reservar.");
      return;
    }
    setOpen(next);
  }

  const slots = slotsQuery.data?.slots ?? [];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? (
        <DialogTrigger render={trigger as React.ReactElement} />
      ) : (
        <DialogTrigger className={buttonVariants({ size: "lg", className: "shrink-0 rounded-xl px-6" })}>
          Reservar turno
        </DialogTrigger>
      )}

      <DialogContent className="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-md">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle>Reservar turno</DialogTitle>
          <DialogDescription>Elegí qué te vas a hacer y cuándo.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* 1. Servicios */}
          <section>
            <p className="mb-2 text-sm font-medium">¿Qué te hacés?</p>
            <div className="space-y-2">
              {services.map((s) => {
                const active = selected.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggle(s.id)}
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                      active ? "border-primary bg-accent" : "border-border hover:bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-md border",
                        active ? "border-primary bg-primary text-primary-foreground" : "border-input",
                      )}
                    >
                      {active ? <Check className="size-3.5" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{s.name}</span>
                      <span className="block text-[12px] text-muted-foreground">{s.durationMin} min</span>
                    </span>
                    <span className="shrink-0 text-[14px] font-semibold">{formatMoney(s.price)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Día */}
          <section>
            <p className="mb-2 text-sm font-medium">¿Qué día?</p>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
              {days.map((d) => {
                const active = d.getTime() === day.getTime();
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    onClick={() => setDay(d)}
                    aria-pressed={active}
                    className={cn(
                      "flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border transition-colors active:scale-95",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    <span className="text-[11px] font-medium uppercase opacity-80">
                      {dayLabel(d, today).split(" ")[0]}
                    </span>
                    <span className="text-[16px] font-bold leading-none">{DAY_NUM.format(d)}</span>
                    <span className="text-[10px] uppercase opacity-70">
                      {MONTH_SHORT.format(d).replace(".", "")}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Horario */}
          <section>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
              <Clock className="size-3.5 text-muted-foreground" /> ¿A qué hora?
            </p>

            {totalMin === 0 ? (
              <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px] text-muted-foreground">
                Elegí al menos un servicio para ver los horarios libres.
              </p>
            ) : slotsQuery.isLoading ? (
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="shimmer h-10 rounded-lg bg-muted" />
                ))}
              </div>
            ) : slots.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-3.5 py-4 text-center text-[13px] text-muted-foreground">
                No hay horarios libres ese día. Probá con otro.
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {slots.map((iso) => {
                  const active = slot === iso;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSlot(iso)}
                      aria-pressed={active}
                      className={cn(
                        "h-10 rounded-lg border text-[13px] font-medium tabular-nums transition-colors active:scale-95",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card hover:bg-muted",
                      )}
                    >
                      {HOUR.format(new Date(iso))}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Ubicación de referencia */}
          <section>
            <p className="mb-1 flex items-center gap-1.5 text-sm font-medium">
              <MapPin className="size-3.5 text-muted-foreground" /> ¿Desde dónde vas?
            </p>
            <p className="mb-2 text-[12px] text-muted-foreground">
              Con esto le proponemos al profesional los locales más cercanos a vos.
            </p>
            {geoStatus === "ready" ? (
              <p className="rounded-xl bg-accent/60 px-3.5 py-2.5 text-[13px]">
                Usando tu ubicación actual.{" "}
                <button type="button" onClick={requestGeo} className="font-medium text-primary hover:underline">
                  Actualizar
                </button>
              </p>
            ) : (
              <Button type="button" variant="outline" className="w-full" onClick={requestGeo}>
                <LocateFixed className="size-4" />
                {geoStatus === "locating" ? "Buscando…" : "Usar mi ubicación"}
              </Button>
            )}
          </section>
        </div>

        {/* Barra fija: total + acción principal siempre visibles */}
        <div className="border-t border-border px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))]">
          <div className="mb-2.5 flex items-baseline justify-between">
            <span className="text-[13px] text-muted-foreground">
              {totalMin > 0 ? `${totalMin} min` : "Sin servicios"}
            </span>
            <span className="text-[18px] font-bold">{formatMoney(totalPrice)}</span>
          </div>
          <Button
            size="lg"
            className="w-full"
            disabled={!slot || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Spinner /> : null}
            {slot ? `Pedir turno · ${HOUR.format(new Date(slot))}` : "Elegí un horario"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
