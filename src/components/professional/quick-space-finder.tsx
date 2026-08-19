"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ImageOff, MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/shared/loading";
import { availabilityApi } from "@/lib/api/availability";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { rentalsApi } from "@/lib/api/rentals";
import { formatMoney, formatTime } from "@/lib/format";
import { useGeolocation } from "@/lib/use-geolocation";
import { cn } from "@/lib/utils";

const DURATIONS = [
  { label: "30 min", hours: 0.5 },
  { label: "1 h", hours: 1 },
  { label: "2 h", hours: 2 },
  { label: "3 h", hours: 3 },
];

const OPEN_HOUR = 9;
const LAST_START_HOUR = 19;

/**
 * "Necesito un lugar ahora" es el caso más común, así que arrancamos en la próxima media
 * hora. Pero si estamos fuera del horario comercial (de madrugada, por ejemplo) saltamos a
 * la próxima apertura: si no, la búsqueda daría 0 y parecería que no hay nada disponible.
 */
function nextSlot(): { at: Date; isNow: boolean } {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() > 30 ? 60 : 30);

  if (d.getHours() < OPEN_HOUR) {
    d.setHours(OPEN_HOUR + 1, 0, 0, 0);
    return { at: d, isNow: false };
  }
  if (d.getHours() >= LAST_START_HOUR) {
    d.setDate(d.getDate() + 1);
    d.setHours(OPEN_HOUR + 1, 0, 0, 0);
    return { at: d, isNow: false };
  }
  return { at: d, isNow: true };
}

const DAY_LABEL = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short" });

/**
 * Reserva rápida desde el home: el profesional entra, elige cuánto tiempo necesita y
 * reserva en dos toques. Sin pantallas intermedias ni formularios.
 */
export function QuickSpaceFinder() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status: geoStatus, coords } = useGeolocation();
  const [hours, setHours] = useState(1);
  const [slot] = useState(() => nextSlot());
  const start = slot.at;

  const end = new Date(start.getTime() + hours * 3600_000);
  const isToday = start.toDateString() === new Date().toDateString();

  const profileQuery = useQuery({
    queryKey: ["professional", "me"],
    queryFn: () => professionalsApi.myProfile(),
    retry: false,
  });
  const myCategoryId = profileQuery.data?.categories?.[0]?.category.id;

  const searchQuery = useQuery({
    queryKey: ["quick-spaces", start.toISOString(), hours, coords.lat, coords.lng, myCategoryId],
    queryFn: () =>
      availabilityApi.findSpaces({
        start: start.toISOString(),
        end: end.toISOString(),
        lat: coords.lat,
        lng: coords.lng,
        radiusKm: 25,
        categoryId: myCategoryId,
      }),
    enabled: geoStatus !== "locating",
  });

  const rentMutation = useMutation({
    mutationFn: (spaceId: string) =>
      rentalsApi.create({ spaceId, startDatetime: start.toISOString(), endDatetime: end.toISOString() }),
    onSuccess: () => {
      toast.success("¡Espacio reservado!");
      queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
      router.push("/professional/rentals");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos reservar ese espacio.")),
  });

  const top = (searchQuery.data ?? []).slice(0, 3);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-semibold">
          <MapPin className="size-4 text-primary" /> Espacios cerca tuyo
        </h2>
        <Link
          href="/professional/spaces"
          className="-mr-2 flex min-h-9 shrink-0 items-center rounded-lg px-2 text-[13px] font-medium text-primary transition-colors hover:bg-muted"
        >
          Ver todos
        </Link>
      </div>

      <p className="mt-3 text-[13px] font-medium text-muted-foreground">¿Por cuánto tiempo?</p>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
        {DURATIONS.map((d) => (
          <button
            key={d.label}
            type="button"
            onClick={() => setHours(d.hours)}
            className={cn(
              "h-9 shrink-0 rounded-full border px-4 text-[13px] font-medium transition-colors active:scale-95",
              hours === d.hours
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card hover:bg-muted",
            )}
          >
            {d.label}
          </button>
        ))}
      </div>

      <p className="mt-2.5 rounded-lg bg-muted/60 px-3 py-2 text-[12px] text-muted-foreground">
        {slot.isNow ? "Empieza ahora" : `${isToday ? "Hoy" : DAY_LABEL.format(start)} al abrir`}:{" "}
        <span className="font-medium text-foreground">
          {formatTime(start)}–{formatTime(end)}
        </span>{" "}
        ·{" "}
        <Link href="/professional/spaces" className="font-medium text-primary hover:underline">
          elegir otro horario
        </Link>
      </p>

      <div className="mt-3 space-y-2">
        {searchQuery.isLoading ? (
          [0, 1, 2].map((i) => <div key={i} className="shimmer h-[72px] rounded-xl bg-muted" />)
        ) : top.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
            <p className="text-[13px] font-medium">No hay espacios libres ahora</p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">Probá con otro horario o rubro.</p>
            <Button variant="outline" size="sm" className="mt-3 rounded-xl" render={<Link href="/professional/spaces" />} nativeButton={false}>
              Buscar con filtros
            </Button>
          </div>
        ) : (
          top.map((s) => {
            const cover = s.photos?.[0];
            return (
              <div
                key={s.spaceId}
                className="interactive flex items-center gap-3 rounded-xl border border-border bg-card p-2.5"
              >
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cover.url}
                    alt={s.venue.name}
                    className="size-14 shrink-0 rounded-lg object-cover"
                    loading="eager"
                  />
                ) : (
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <ImageOff className="size-4" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold leading-tight">{s.venue.name}</p>
                  <p className="truncate text-[12px] text-muted-foreground">{s.spaceName}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted-foreground">
                    <MapPin className="size-3 shrink-0" />
                    {s.distanceKm !== null
                      ? s.distanceKm < 1
                        ? `${Math.round(s.distanceKm * 1000)} m`
                        : `${s.distanceKm.toFixed(1)} km`
                      : "—"}
                    <span aria-hidden>·</span>
                    {formatMoney(s.basePriceHour)}/h
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-[13px] font-bold">
                    {formatMoney(Number(s.basePriceHour) * hours)}
                  </span>
                  <Button
                    size="sm"
                    className="rounded-lg"
                    disabled={rentMutation.isPending}
                    onClick={() => rentMutation.mutate(s.spaceId)}
                  >
                    {rentMutation.isPending && rentMutation.variables === s.spaceId ? (
                      <Spinner />
                    ) : null}
                    Reservar
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {top.length > 0 ? (
        <Link
          href="/professional/spaces"
          className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-[13px] font-medium transition-colors hover:bg-muted"
        >
          Ver todos los espacios <ArrowRight className="size-3.5" />
        </Link>
      ) : null}
    </section>
  );
}
