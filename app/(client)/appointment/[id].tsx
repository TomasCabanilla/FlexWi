import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleCheck, Hand, Star } from "lucide-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { BookingSteps } from "@/components/client/booking-steps";
import { ReviewSheet } from "@/components/client/review-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenLoader, ScreenScroll } from "@/components/shared/screen";
import { StatusBadge, appointmentMeta } from "@/components/shared/status-badge";
import { VenueCard } from "@/components/shared/venue-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Countdown } from "@/components/ui/countdown";
import { Separator } from "@/components/ui/separator";
import { ConfirmSheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { appointmentsApi } from "@/lib/api/appointments";
import { apiErrorMessage } from "@/lib/api/client";
import { reviewsApi } from "@/lib/api/reviews";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";

const LONG_DATE = new Intl.DateTimeFormat("es-AR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const HOUR = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function distanceLabel(km: number): string {
  return km < 1 ? `a ~${Math.round(km * 1000)} m` : `a ~${km.toFixed(1)} km`;
}

/** Qué avisarle al cliente según en qué estado quedó el turno tras responder la propuesta. */
function respondMessage(status: string): string {
  if (status === "CONFIRMED") return "¡Turno confirmado!";
  if (status === "RENEGOTIATING") return "Le avisamos al profesional para que busque otro lugar.";
  return "Turno cancelado.";
}

export default function ClientAppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const query = useQuery({
    queryKey: ["appointment", id],
    queryFn: () => appointmentsApi.getOne(id as string),
    enabled: !!id,
    // El turno cambia solo (el profesional propone, los TTL vencen): sin refresco periódico
    // el cliente se queda mirando una pantalla que ya no refleja la realidad.
    refetchInterval: 20_000,
  });

  const myReviews = useQuery({ queryKey: ["reviews", "mine"], queryFn: () => reviewsApi.mine() });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    void queryClient.invalidateQueries({ queryKey: ["appointments", "mine"] });
  }

  const respond = useMutation({
    mutationFn: (accept: boolean) => appointmentsApi.respond(id as string, { accept }),
    onSuccess: (res) => {
      toast.success(respondMessage(res.status));
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos procesar tu respuesta.")),
  });

  const cancel = useMutation({
    mutationFn: () => appointmentsApi.cancel(id as string),
    onSuccess: () => {
      toast.success("Turno cancelado");
      setConfirmCancel(false);
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos cancelar el turno.")),
  });

  const arrived = useMutation({
    mutationFn: () => appointmentsApi.arrived(id as string),
    onSuccess: () => toast.success("Le avisamos que llegaste", "El profesional ya está en aviso."),
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos avisar tu llegada.")),
  });

  // Cuando vence un contador, lo único confiable es preguntarle al servidor en qué estado quedó.
  const onExpire = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["appointment", id] });
  }, [queryClient, id]);

  if (query.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Tu turno" back />
        <ScreenLoader />
      </Screen>
    );
  }

  const appt = query.data;
  if (!appt) {
    return (
      <Screen>
        <ScreenHeader title="Tu turno" back />
        <View className="px-4">
          <EmptyState
            mood="busca"
            title="No encontramos este turno"
            description="Puede que se haya cancelado o que el link ya no sea válido."
            action={
              <Button
                variant="outline"
                onPress={() => router.replace("/(client)/appointments" as never)}
              >
                Ver mis turnos
              </Button>
            }
          />
        </View>
      </Screen>
    );
  }

  const proName = appt.professional
    ? `${appt.professional.user.firstName} ${appt.professional.user.lastName}`
    : "el profesional";
  const proposal = appt.proposals?.[0];
  const alreadyReviewed = (myReviews.data ?? []).some((r) => r.appointmentId === id);

  const start = new Date(appt.startDatetime);
  const end = new Date(start.getTime() + appt.totalDurationMin * 60_000);

  const venueChips = [
    proposal?.distanceKm ? { label: distanceLabel(Number(proposal.distanceKm)) } : null,
    { label: LONG_DATE.format(start) },
    { label: `hasta ${HOUR.format(end)}` },
  ].filter((c): c is { label: string } => !!c);

  const canCancel = ["REQUESTED", "LOCATION_PROPOSED", "RENEGOTIATING", "CONFIRMED"].includes(
    appt.status,
  );

  return (
    <Screen>
      <ScreenHeader
        title="Tu turno"
        back
        right={<StatusBadge map={appointmentMeta} value={appt.status} />}
      />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
      >
        {/* Cuándo y cuánto: el resumen que se mira primero. */}
        <View className="gap-3">
          <Text variant="display">{LONG_DATE.format(start)}</Text>

          <Card className="gap-2 p-4">
            {appt.services.map((s) => (
              <View key={s.serviceId} className="flex-row items-center justify-between gap-3">
                <Text variant="label" numberOfLines={1} className="flex-1">
                  {s.nameSnapshot} · {s.durationMinSnapshot} min
                </Text>
                <Text variant="label" muted>
                  {formatMoney(s.priceSnapshot)}
                </Text>
              </View>
            ))}
            <Separator />
            <View className="flex-row items-center justify-between">
              <Text variant="heading">Total</Text>
              <Text variant="heading">{formatMoney(appt.totalAmount)}</Text>
            </View>
          </Card>
        </View>

        {/* 1 · Esperando que el profesional elija dónde atender. */}
        {appt.status === "REQUESTED" ? (
          <Card className="items-center gap-3 border-warning/40 bg-warning/5 p-4">
            <Text variant="heading">Buscando dónde atenderte</Text>
            <Countdown
              deadline={appt.proResponseDeadline}
              label={`${proName} tiene tiempo`}
              onExpire={onExpire}
            />
            <Text variant="label" muted className="text-center">
              Tu horario ya quedó reservado. {proName} trabaja alquilando espacios, así que está
              eligiendo el local más cercano a vos.
            </Text>
            <BookingSteps current="REQUESTED" />
            <View className="w-full rounded-xl bg-card px-3.5 py-2.5">
              <Text variant="label" muted className="text-center">
                Todavía no pagaste nada. Si no responde a tiempo, el turno se cancela solo.
              </Text>
            </View>
          </Card>
        ) : null}

        {/* 2 · Te proponen un lugar: la única decisión real del cliente. */}
        {appt.status === "LOCATION_PROPOSED" && appt.proposedVenue ? (
          <>
            <Card className="items-center gap-3 border-primary/40 bg-accent/40 p-4">
              <Text variant="heading">Te proponen un lugar</Text>
              {appt.clientResponseDeadline ? (
                <Countdown deadline={appt.clientResponseDeadline} onExpire={onExpire} />
              ) : null}
              <Text variant="label" muted className="text-center">
                Si no respondés a tiempo, el lugar se libera y {proName} te propone otro.
              </Text>
            </Card>

            <VenueCard
              name={appt.proposedVenue.name}
              address={appt.proposedVenue.address}
              city={appt.proposedVenue.city}
              lat={appt.proposedVenue.lat}
              lng={appt.proposedVenue.lng}
              chips={venueChips}
              timezoneNote="Horario del local (ART)"
            />

            <View className="gap-2">
              <Button size="lg" loading={respond.isPending} onPress={() => respond.mutate(true)}>
                Aceptar y confirmar
              </Button>
              <Button
                variant="outline"
                size="lg"
                disabled={respond.isPending}
                onPress={() => respond.mutate(false)}
              >
                Prefiero otro lugar
              </Button>
            </View>
          </>
        ) : null}

        {/* 3 · El profesional está buscando otra opción. */}
        {appt.status === "RENEGOTIATING" ? (
          <Card className="gap-3 border-warning/40 bg-warning/5 p-4">
            <Text variant="heading">Buscando otro lugar</Text>
            <Text variant="label" muted>
              {proName} está viendo qué otro local tiene disponible para tu horario. Te avisamos
              apenas haya una propuesta nueva.
            </Text>
            <BookingSteps current="REQUESTED" />
          </Card>
        ) : null}

        {/* 4 · Confirmado: dónde ir y qué mostrar al llegar. */}
        {appt.status === "CONFIRMED" || appt.status === "IN_PROGRESS" ? (
          <>
            <Card className="flex-row items-start gap-3 border-success/40 bg-success/5 p-4">
              <CircleCheck size={20} color={colors.success} style={{ marginTop: 1 }} />
              <View className="min-w-0 flex-1">
                <Text variant="body" className="font-semibold">
                  Turno confirmado
                </Text>
                {appt.proposedVenue ? (
                  <Text variant="label" muted>
                    Te esperan en {appt.proposedVenue.name} — {appt.proposedVenue.address}.
                  </Text>
                ) : null}
              </View>
            </Card>

            {appt.proposedVenue ? (
              <VenueCard
                name={appt.proposedVenue.name}
                address={appt.proposedVenue.address}
                city={appt.proposedVenue.city}
                lat={appt.proposedVenue.lat}
                lng={appt.proposedVenue.lng}
                chips={venueChips}
                timezoneNote="Horario del local (ART)"
              />
            ) : null}

            {appt.confirmationCode ? (
              <Card className="items-center gap-2 p-5">
                <Text variant="label" muted>
                  Mostrá este código al llegar
                </Text>
                {/* En mayúsculas y espaciado: se lee en voz alta o se tipea a mano en el local. */}
                <Text className="text-[26px] font-bold tracking-[4px] text-foreground">
                  {appt.confirmationCode.toUpperCase()}
                </Text>
              </Card>
            ) : null}

            <Button
              variant="secondary"
              size="lg"
              loading={arrived.isPending}
              onPress={() => arrived.mutate()}
            >
              <Hand size={17} color={colors.secondaryForeground} />
              <Text variant="label" className="font-semibold text-secondary-foreground">
                Ya llegué, avisale
              </Text>
            </Button>
          </>
        ) : null}

        {/* 5 · Terminado: la reseña. */}
        {appt.status === "COMPLETED" ? (
          <Card className="flex-row items-center gap-3 p-4">
            <Star size={18} color={colors.warning} fill={colors.warning} />
            <Text variant="body" className="flex-1">
              {alreadyReviewed ? "Ya dejaste tu reseña" : "¿Cómo te fue?"}
            </Text>
            {alreadyReviewed ? (
              <Badge tone="success">Reseñado</Badge>
            ) : (
              <Button size="sm" onPress={() => setReviewOpen(true)}>
                Dejar reseña
              </Button>
            )}
          </Card>
        ) : null}

        {/* Salidas, siempre al final y en orden de peso. */}
        <View className="gap-2">
          {canCancel ? (
            <Button variant="outline" size="lg" onPress={() => setConfirmCancel(true)}>
              Cancelar turno
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="lg"
            onPress={() => router.replace("/(client)/appointments" as never)}
          >
            Ver todos mis turnos
          </Button>
        </View>
      </ScreenScroll>

      <ReviewSheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        appointmentId={id as string}
      />

      <ConfirmSheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancel.mutate()}
        loading={cancel.isPending}
        title="¿Cancelar el turno?"
        description={
          appt.status === "CONFIRMED"
            ? "Se libera el lugar reservado y le avisamos al profesional. No vas a poder deshacerlo."
            : "Se libera tu horario y le avisamos al profesional."
        }
        confirmLabel="Sí, cancelar"
        destructive
      />
    </Screen>
  );
}
