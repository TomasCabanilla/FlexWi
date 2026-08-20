import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Building2, ChevronDown, CircleCheck, Sparkles, UserX } from "lucide-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenLoader, ScreenScroll } from "@/components/shared/screen";
import { StatusBadge, appointmentMeta } from "@/components/shared/status-badge";
import { InfoChip, VenueCard } from "@/components/shared/venue-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Countdown } from "@/components/ui/countdown";
import { Separator } from "@/components/ui/separator";
import { ConfirmSheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { appointmentsApi } from "@/lib/api/appointments";
import { apiErrorMessage } from "@/lib/api/client";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Cuántas opciones se muestran antes de plegar el resto (evita listas kilométricas). */
const VISIBLE_OPTIONS = 5;

const LONG_DATE = new Intl.DateTimeFormat("es-AR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function distanceLabel(km: number): string {
  return km < 1
    ? `a ~${Math.round(km * 1000)} m del cliente`
    : `a ~${km.toFixed(1)} km del cliente`;
}

export default function ProAppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const [confirmNoShow, setConfirmNoShow] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const query = useQuery({
    queryKey: ["appointment", id],
    queryFn: () => appointmentsApi.getOne(id as string),
    enabled: !!id,
    refetchInterval: 20_000,
  });

  const needsProposal =
    query.data?.status === "REQUESTED" || query.data?.status === "RENEGOTIATING";

  const venuesQuery = useQuery({
    queryKey: ["appointment", id, "available-venues"],
    queryFn: () => appointmentsApi.availableVenues(id as string),
    enabled: needsProposal,
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    void queryClient.invalidateQueries({ queryKey: ["appointments", "incoming"] });
  }

  const propose = useMutation({
    mutationFn: ({ venueId, spaceId }: { venueId: string; spaceId: string }) =>
      appointmentsApi.propose(id as string, venueId, spaceId),
    onSuccess: () => {
      toast.success("Propuesta enviada", "Ahora el cliente tiene que aceptarla.");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos proponer ese lugar.")),
  });

  const noShow = useMutation({
    mutationFn: () => appointmentsApi.markNoShow(id as string),
    onSuccess: (res) => {
      toast.success(
        res.forgiven
          ? "Marcado como no-show (primera falta, perdonada)"
          : "Turno marcado como no-show",
      );
      setConfirmNoShow(false);
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos marcar el no-show.")),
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

  const onExpire = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["appointment", id] });
  }, [queryClient, id]);

  if (query.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Turno" back />
        <ScreenLoader />
      </Screen>
    );
  }

  const appt = query.data;
  if (!appt) {
    return (
      <Screen>
        <ScreenHeader title="Turno" back />
        <View className="px-4">
          <EmptyState
            mood="busca"
            title="No encontramos este turno"
            description="Puede que se haya cancelado o vencido."
          />
        </View>
      </Screen>
    );
  }

  const clientName = appt.client?.user.firstName ?? "el cliente";
  const start = new Date(appt.startDatetime);
  const hours = appt.totalDurationMin / 60;
  const options = venuesQuery.data ?? [];
  const visible = showAll ? options : options.slice(0, VISIBLE_OPTIONS);
  const hiddenCount = options.length - visible.length;
  const canMarkNoShow = appt.status === "CONFIRMED" || appt.status === "IN_PROGRESS";
  const canCancel = ["REQUESTED", "LOCATION_PROPOSED", "RENEGOTIATING", "CONFIRMED"].includes(
    appt.status,
  );

  return (
    <Screen>
      <ScreenHeader
        title={needsProposal ? "¿Dónde lo atendés?" : "Turno"}
        description={`${LONG_DATE.format(start)} · ${appt.totalDurationMin} min`}
        back
        right={<StatusBadge map={appointmentMeta} value={appt.status} />}
      />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
      >
        {/* Reloj + reglas del juego, arriba de todo: es lo que condiciona la decisión. */}
        {needsProposal ? (
          <Card className="flex-row items-center gap-4 p-4">
            <Countdown deadline={appt.proResponseDeadline} size={88} onExpire={onExpire} />
            <Text variant="label" muted className="min-w-0 flex-1">
              Cuando elijas, el cliente tiene 15 minutos para aceptar. Los lugares están ordenados
              por cercanía a su ubicación.
            </Text>
          </Card>
        ) : null}

        {/* Qué pidió el cliente. Compacto: en esta pantalla la decisión es el lugar. */}
        <Card className="gap-2 p-4">
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption">Turno con</Text>
            <Text variant="label" className="font-semibold">
              {clientName}
            </Text>
          </View>
          <Separator />
          {(appt.services ?? []).map((s) => (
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
            <Text variant="heading">Cobrás</Text>
            <Text variant="heading">{formatMoney(appt.totalAmount)}</Text>
          </View>
        </Card>

        {/* Las opciones de lugar: una tarjeta por espacio, con su costo real. */}
        {needsProposal ? (
          venuesQuery.isLoading ? (
            <Text variant="label" muted>
              Buscando espacios disponibles…
            </Text>
          ) : options.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No hay espacios libres en ese horario"
              description="Podés esperar a que se libere alguno o pedirle al cliente otro horario."
            />
          ) : (
            <>
              {visible.map((o, i) => {
                // El alquiler es plata del profesional: sin este número la decisión es a ciegas.
                const cost = o.stationed ? 0 : Number(o.basePriceHour) * hours;
                const pending = propose.isPending && propose.variables?.spaceId === o.spaceId;
                return (
                  <Card key={o.spaceId} className={cn("gap-3 p-4", i === 0 && "border-primary/50")}>
                    <View className="flex-row items-start justify-between gap-3">
                      <View className="min-w-0 flex-1 gap-1">
                        <View className="flex-row flex-wrap items-center gap-1.5">
                          <Text variant="heading" numberOfLines={1} className="shrink">
                            {o.venueName}
                          </Text>
                          {i === 0 ? (
                            <View className="flex-row items-center gap-1 rounded-full bg-primary px-2 py-0.5">
                              <Sparkles size={10} color={colors.primaryForeground} />
                              <Text className="text-[10px] font-bold text-primary-foreground">
                                Más cerca
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text variant="label" muted numberOfLines={1}>
                          {o.spaceName} · {o.address}
                        </Text>
                        {o.distanceKm !== null ? (
                          <InfoChip tone="success">{distanceLabel(o.distanceKm)}</InfoChip>
                        ) : null}
                      </View>

                      <View className="items-end">
                        <Text variant="caption">te cuesta</Text>
                        <Text variant="title" className="tabular-nums">
                          {o.stationed ? "Sin costo" : formatMoney(cost)}
                        </Text>
                        {o.stationed ? (
                          <Text variant="label" muted>
                            ya lo alquilaste
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <Button
                      variant="accent"
                      loading={pending}
                      disabled={propose.isPending}
                      onPress={() => propose.mutate({ venueId: o.venueId, spaceId: o.spaceId })}
                    >
                      Proponer este lugar
                    </Button>
                  </Card>
                );
              })}

              {hiddenCount > 0 ? (
                <Button variant="outline" onPress={() => setShowAll(true)}>
                  <ChevronDown size={16} color={colors.foreground} />
                  <Text variant="label" className="font-semibold">
                    Ver {hiddenCount} opción{hiddenCount > 1 ? "es" : ""} más lejos
                  </Text>
                </Button>
              ) : null}
            </>
          )
        ) : null}

        {/* Ya propuesto: la pelota está del otro lado. */}
        {appt.status === "LOCATION_PROPOSED" && appt.proposedVenue ? (
          <>
            <Card className="items-center gap-3 border-primary/40 bg-accent/40 p-4">
              <Text variant="heading">Esperando a {clientName}</Text>
              {appt.clientResponseDeadline ? (
                <Countdown
                  deadline={appt.clientResponseDeadline}
                  label="Tiene tiempo para aceptar"
                  onExpire={onExpire}
                />
              ) : null}
              <Text variant="label" muted className="text-center">
                Si no acepta a tiempo, el lugar se libera y vas a poder proponer otro.
              </Text>
            </Card>

            <VenueCard
              title="Lugar propuesto"
              name={appt.proposedVenue.name}
              address={appt.proposedVenue.address}
              city={appt.proposedVenue.city}
              lat={appt.proposedVenue.lat}
              lng={appt.proposedVenue.lng}
            />
          </>
        ) : null}

        {/* Confirmado: a partir de acá el dinero se maneja desde el bloque de alquiler. */}
        {appt.status === "CONFIRMED" || appt.status === "IN_PROGRESS" ? (
          <>
            <Card className="flex-row items-start gap-3 border-success/40 bg-success/5 p-4">
              <CircleCheck size={20} color={colors.success} style={{ marginTop: 1 }} />
              <View className="min-w-0 flex-1">
                <Text variant="body" className="font-semibold">
                  Turno confirmado
                </Text>
                <Text variant="label" muted>
                  El check-in y el check-out del espacio se hacen desde Mis bloques: ahí se define
                  cuánto pagás de alquiler.
                </Text>
              </View>
            </Card>

            {appt.proposedVenue ? (
              <VenueCard
                title="Dónde lo atendés"
                name={appt.proposedVenue.name}
                address={appt.proposedVenue.address}
                city={appt.proposedVenue.city}
                lat={appt.proposedVenue.lat}
                lng={appt.proposedVenue.lng}
              />
            ) : null}

            <Button size="lg" onPress={() => router.push("/(professional)/rentals" as never)}>
              Ir a Mis bloques
            </Button>

            {canMarkNoShow ? (
              <Button variant="ghost" onPress={() => setConfirmNoShow(true)}>
                <UserX size={16} color={colors.destructive} />
                <Text variant="label" className="font-semibold text-destructive">
                  El cliente no se presentó
                </Text>
              </Button>
            ) : null}
          </>
        ) : null}

        {canCancel ? (
          <Button variant="outline" size="lg" onPress={() => setConfirmCancel(true)}>
            Cancelar turno
          </Button>
        ) : null}
      </ScreenScroll>

      <ConfirmSheet
        open={confirmNoShow}
        onClose={() => setConfirmNoShow(false)}
        onConfirm={() => noShow.mutate()}
        loading={noShow.isPending}
        title="¿El cliente no vino?"
        description="Se cobra la penalidad por ausencia y el turno queda cerrado. Si es su primera falta, se le perdona automáticamente."
        confirmLabel="Sí, no se presentó"
        destructive
      />

      <ConfirmSheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancel.mutate()}
        loading={cancel.isPending}
        title="¿Cancelar el turno?"
        description="Se libera el espacio reservado y le avisamos al cliente. No vas a poder deshacerlo."
        confirmLabel="Sí, cancelar"
        destructive
      />
    </Screen>
  );
}
