"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, MapPin, QrCode, Ticket } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ReviewDialog } from "@/components/client/review-dialog";
import { PageSpinner } from "@/components/shared/loading";
import { StatusBadge } from "@/components/shared/status-badge";
import { BookingSteps } from "@/components/client/booking-steps";
import { appointmentsApi } from "@/lib/api/appointments";
import { apiErrorMessage } from "@/lib/api/client";
import { reviewsApi } from "@/lib/api/reviews";
import { appointmentStatusMeta } from "@/lib/status-meta";
import { formatDateTime, formatMoney } from "@/lib/format";

export default function ClientAppointmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["appointment", id],
    queryFn: () => appointmentsApi.getOne(id),
  });

  const myReviews = useQuery({ queryKey: ["reviews", "mine"], queryFn: () => reviewsApi.mine() });

  const respondMutation = useMutation({
    mutationFn: (accept: boolean) => appointmentsApi.respond(id, { accept }),
    onSuccess: (res) => {
      toast.success(acceptLabel(res.status));
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      queryClient.invalidateQueries({ queryKey: ["appointments", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos procesar tu respuesta.")),
  });

  function acceptLabel(status: string) {
    if (status === "CONFIRMED") return "¡Turno confirmado!";
    if (status === "RENEGOTIATING") return "Le avisamos al profesional para que busque otro lugar.";
    return "Turno cancelado.";
  }

  if (query.isLoading) return <PageSpinner />;
  if (query.isError || !query.data) {
    return <p className="text-sm text-muted-foreground">No encontramos este turno.</p>;
  }

  const appt = query.data;
  const proName = appt.professional
    ? `${appt.professional.user.firstName} ${appt.professional.user.lastName}`
    : "Profesional";
  const latestProposal = appt.proposals?.[0];
  const alreadyReviewed = myReviews.data?.some((r) => r.appointmentId === id);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/client/appointments" className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <ArrowLeft className="size-4" /> Mis turnos
      </Link>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <p className="text-sm text-muted-foreground">Turno con</p>
            {appt.professional ? (
              <Link href={`/pro/${appt.professional.publicSlug}`} className="text-lg font-semibold hover:underline">
                {proName}
              </Link>
            ) : (
              <p className="text-lg font-semibold">{proName}</p>
            )}
          </div>
          <StatusBadge map={appointmentStatusMeta} status={appt.status} />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 text-sm">
            <Clock className="size-4 text-muted-foreground" />
            {formatDateTime(appt.startDatetime)} · {appt.totalDurationMin} min
          </div>
          {appt.proposedVenue ? (
            <div className="flex items-center gap-2 text-sm">
              <MapPin className="size-4 text-muted-foreground" />
              {appt.proposedVenue.name} — {appt.proposedVenue.address}
            </div>
          ) : null}

          <Separator />

          <div className="space-y-1.5">
            {appt.services.map((s) => (
              <div key={s.serviceId} className="flex items-center justify-between text-sm">
                <span>{s.nameSnapshot}</span>
                <span className="text-muted-foreground">{formatMoney(s.priceSnapshot)}</span>
              </div>
            ))}
            <Separator className="my-1" />
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Total</span>
              <span>{formatMoney(appt.totalAmount)}</span>
            </div>
          </div>

          {appt.confirmationCode && appt.status === "CONFIRMED" ? (
            <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <QrCode className="size-4 text-muted-foreground" />
              Código de confirmación: <span className="font-mono font-medium">{appt.confirmationCode}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {appt.status === "LOCATION_PROPOSED" && latestProposal ? (
        <Card className="border-primary/30 bg-primary/[0.03]">
          <CardHeader>
            <p className="font-medium">
              {proName} propuso un lugar {latestProposal.distanceKm ? `a ${Number(latestProposal.distanceKm).toFixed(1)} km tuyo` : ""}
            </p>
            <p className="text-sm text-muted-foreground">Aceptá o rechazá para que {proName} busque otra opción.</p>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button disabled={respondMutation.isPending} onClick={() => respondMutation.mutate(true)}>
              Aceptar
            </Button>
            <Button variant="outline" disabled={respondMutation.isPending} onClick={() => respondMutation.mutate(false)}>
              Rechazar
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {appt.status === "REQUESTED" ? (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="space-y-3 py-4">
            <div>
              <p className="text-[15px] font-semibold">Ya le avisamos a {proName}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                Tu horario quedó reservado para vos. Falta que {proName} elija en qué local te
                atiende — trabaja alquilando espacios, así que busca el más cercano a vos.
              </p>
            </div>
            <BookingSteps current="REQUESTED" />
            {/* El deadline va al final: el formato local termina en "a. m." y dejarlo en el
                medio de la oración producía un punto doble. */}
            <p className="text-[13px] text-muted-foreground">
              Si no responde antes de las{" "}
              <span className="font-medium text-foreground">{formatDateTime(appt.proResponseDeadline)}</span>{" "}
              el turno se cancela solo y no se te cobra nada.
            </p>
            <p className="rounded-lg bg-background/70 px-3 py-2 text-[12px] text-muted-foreground">
              Todavía no pagaste nada. El pago se toma recién cuando aceptes el lugar.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {appt.status === "RENEGOTIATING" ? (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="py-4 text-sm text-muted-foreground">
            {proName} está buscando otro lugar disponible para tu turno.
          </CardContent>
        </Card>
      ) : null}

      {appt.status === "COMPLETED" ? (
        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Ticket className="size-4" /> {alreadyReviewed ? "Ya dejaste tu reseña" : "¿Cómo te fue?"}
            </p>
            {!alreadyReviewed ? <ReviewDialog appointmentId={id} /> : <Badge variant="secondary">Reseñado</Badge>}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
