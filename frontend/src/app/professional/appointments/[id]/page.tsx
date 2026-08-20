"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, ChevronDown, Clock, MapPin, Sparkles, UserX } from "lucide-react";
import Link from "next/link";
import { use, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageSpinner, Spinner } from "@/components/shared/loading";
import { StatusBadge } from "@/components/shared/status-badge";
import { appointmentsApi } from "@/lib/api/appointments";
import { apiErrorMessage } from "@/lib/api/client";
import { appointmentStatusMeta } from "@/lib/status-meta";
import { formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AvailableVenueOption } from "@/lib/api/types";

/** Cuántas opciones mostramos antes de plegar el resto (evita listas kilométricas). */
const VISIBLE_OPTIONS = 4;

export default function ProAppointmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);

  const query = useQuery({ queryKey: ["appointment", id], queryFn: () => appointmentsApi.getOne(id) });
  const needsProposal = query.data?.status === "REQUESTED" || query.data?.status === "RENEGOTIATING";

  const venuesQuery = useQuery({
    queryKey: ["appointment", id, "available-venues"],
    queryFn: () => appointmentsApi.availableVenues(id),
    enabled: needsProposal,
  });

  /** Agrupa por local: varios espacios del mismo local son una sola opción de lugar. */
  const groups = useMemo(() => {
    const byVenue = new Map<string, { venue: AvailableVenueOption; spaces: AvailableVenueOption[] }>();
    for (const o of venuesQuery.data ?? []) {
      const g = byVenue.get(o.venueId);
      if (g) g.spaces.push(o);
      else byVenue.set(o.venueId, { venue: o, spaces: [o] });
    }
    return Array.from(byVenue.values());
  }, [venuesQuery.data]);

  const visible = showAll ? groups : groups.slice(0, VISIBLE_OPTIONS);
  const hiddenCount = groups.length - visible.length;

  const proposeMutation = useMutation({
    mutationFn: ({ venueId, spaceId }: { venueId: string; spaceId: string }) =>
      appointmentsApi.propose(id, venueId, spaceId),
    onSuccess: () => {
      toast.success("Propuesta enviada. Esperamos que el cliente confirme.");
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      queryClient.invalidateQueries({ queryKey: ["appointments", "incoming"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos proponer ese lugar.")),
  });

  const noShowMutation = useMutation({
    mutationFn: () => appointmentsApi.markNoShow(id),
    onSuccess: (res) => {
      toast.success(res.forgiven ? "Marcado como no-show (primera falta, perdonada)." : "Turno marcado como no-show.");
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos marcar el no-show.")),
  });

  if (query.isLoading) return <PageSpinner />;
  if (query.isError || !query.data) {
    return <EmptyState title="No encontramos este turno" description="Puede que se haya cancelado o vencido." />;
  }

  const appt = query.data;
  const clientName = appt.client?.user.firstName ?? "Cliente";
  const canMarkNoShow = appt.status === "CONFIRMED" || appt.status === "IN_PROGRESS";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/professional/appointments"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Solicitudes
      </Link>

      {/* Resumen del pedido del cliente */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] text-muted-foreground">Turno con</p>
              <p className="text-xl font-bold tracking-[-0.02em]">{clientName}</p>
            </div>
            <StatusBadge map={appointmentStatusMeta} status={appt.status} />
          </div>

          <div className="grid gap-2 rounded-xl bg-muted/50 p-3 text-[14px]">
            <span className="flex items-center gap-2">
              <Clock className="size-4 shrink-0 text-muted-foreground" />
              {formatDateTime(appt.startDatetime)} · {appt.totalDurationMin} min
            </span>
            {appt.proposedVenue ? (
              <span className="flex items-center gap-2">
                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                {appt.proposedVenue.name} — {appt.proposedVenue.address}
              </span>
            ) : null}
          </div>

          <div className="space-y-1.5">
            {(appt.services ?? []).map((s) => (
              <div key={s.serviceId} className="flex items-center justify-between text-[14px]">
                <span>{s.nameSnapshot}</span>
                <span className="text-muted-foreground">{formatMoney(s.priceSnapshot)}</span>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-border pt-2 font-semibold">
              <span>Total</span>
              <span>{formatMoney(appt.totalAmount)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Elegir dónde atender */}
      {needsProposal ? (
        <section>
          <h2 className="text-lg font-semibold">Elegí dónde atender</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Ordenados por cercanía al cliente. El más cercano suele ser el que más le conviene.
          </p>

          {venuesQuery.isLoading ? (
            <p className="mt-4 text-sm text-muted-foreground">Buscando espacios disponibles…</p>
          ) : groups.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No hay espacios libres en ese horario"
              description="Podés esperar a que se libere alguno o pedirle al cliente otro horario."
              className="mt-4"
            />
          ) : (
            <>
              <div className="mt-4 space-y-3">
                {visible.map((g, i) => (
                  <div
                    key={g.venue.venueId}
                    className={cn(
                      "overflow-hidden rounded-2xl border bg-card shadow-card",
                      i === 0 ? "border-primary/40" : "border-border",
                    )}
                  >
                    <header className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-semibold leading-tight">{g.venue.venueName}</h3>
                          {i === 0 ? (
                            <Badge className="gap-1 rounded-full text-[10px]">
                              <Sparkles className="size-2.5" /> Más cercano
                            </Badge>
                          ) : null}
                          {g.spaces.some((s) => s.stationed) ? (
                            <Badge variant="secondary" className="rounded-full text-[10px]">
                              Ya alquilaste acá
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{g.venue.address}</p>
                      </div>
                      {g.venue.distanceKm !== null ? (
                        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold">
                          {g.venue.distanceKm < 1
                            ? `${Math.round(g.venue.distanceKm * 1000)} m`
                            : `${g.venue.distanceKm.toFixed(1)} km`}
                        </span>
                      ) : null}
                    </header>

                    <ul className="divide-y divide-border border-t border-border">
                      {g.spaces.map((s) => (
                        <li key={s.spaceId} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-medium">{s.spaceName}</p>
                            <p className="text-[12px] text-muted-foreground">
                              {s.stationed ? "Sin costo extra de alquiler" : `${formatMoney(s.basePriceHour)}/h`}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant={s.stationed ? "default" : "outline"}
                            className="shrink-0 rounded-xl"
                            disabled={proposeMutation.isPending}
                            onClick={() => proposeMutation.mutate({ venueId: s.venueId, spaceId: s.spaceId })}
                          >
                            {proposeMutation.isPending &&
                            proposeMutation.variables?.spaceId === s.spaceId ? (
                              <Spinner />
                            ) : null}
                            Proponer
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {hiddenCount > 0 ? (
                <Button variant="outline" className="mt-3 w-full rounded-xl" onClick={() => setShowAll(true)}>
                  <ChevronDown className="size-4" /> Ver {hiddenCount} local{hiddenCount > 1 ? "es" : ""} más lejos
                </Button>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      {appt.status === "LOCATION_PROPOSED" ? (
        <Card className="border-primary/30 bg-primary/[0.03]">
          <CardContent className="text-[14px] text-muted-foreground">
            Le avisamos a {clientName}. Cuando confirme el lugar, el turno queda cerrado.
          </CardContent>
        </Card>
      ) : null}

      {appt.status === "CONFIRMED" || appt.status === "IN_PROGRESS" ? (
        <Card>
          <CardContent className="space-y-3">
            <p className="text-[14px] text-muted-foreground">
              Turno confirmado. Gestioná el check-in y el check-out desde{" "}
              <Link href="/professional/rentals" className="font-medium text-primary hover:underline">
                Mis alquileres
              </Link>
              .
            </p>
            {canMarkNoShow ? (
              <Button
                variant="outline"
                className="w-full rounded-xl"
                disabled={noShowMutation.isPending}
                onClick={() => noShowMutation.mutate()}
              >
                {noShowMutation.isPending ? <Spinner /> : <UserX className="size-4" />}
                El cliente no se presentó
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
