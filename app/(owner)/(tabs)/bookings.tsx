import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react-native";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { OpenDisputeSheet } from "@/components/owner/open-dispute-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { StatusBadge, bookingMeta, disputeMeta } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { venuesApi, type OwnerVenueBooking } from "@/lib/api/venues";
import { formatMoney, formatRange } from "@/lib/format";
import { colors } from "@/lib/theme";

/**
 * Ocupación de los espacios y disputas.
 *
 * El backend expone las reservas por local, así que la pantalla arranca con el primero y
 * ofrece un selector: mostrar todo junto pediría N llamadas y en un teléfono la lista se
 * vuelve inmanejable.
 */
export default function OwnerBookings() {
  const [venueId, setVenueId] = useState<string | undefined>();
  const [disputing, setDisputing] = useState<OwnerVenueBooking | null>(null);

  const venuesQuery = useQuery({
    queryKey: ["venues", "mine"],
    queryFn: () => venuesApi.listMine(),
  });

  useEffect(() => {
    if (!venueId && venuesQuery.data && venuesQuery.data.length > 0)
      setVenueId(venuesQuery.data[0].id);
  }, [venuesQuery.data, venueId]);

  const bookingsQuery = useQuery({
    queryKey: ["venue", venueId, "bookings"],
    queryFn: () => venuesApi.listBookings(venueId as string),
    enabled: !!venueId,
  });

  const venues = venuesQuery.data ?? [];
  const items = [...(bookingsQuery.data ?? [])].sort(
    (a, b) => +new Date(b.startDatetime) - +new Date(a.startDatetime),
  );

  return (
    <Screen>
      <ScreenHeader
        title="Reservas"
        description="Ocupación de tus espacios. Abrí una disputa si algo no coincide."
      />

      {venues.length > 0 ? (
        <View className="px-4 pb-3">
          <Select
            value={venueId}
            onChange={setVenueId}
            options={venues.map((v) => ({ value: v.id, label: v.name }))}
            placeholder="Elegí un local"
            title="¿Qué local querés ver?"
          />
        </View>
      ) : null}

      {bookingsQuery.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={4} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(b) => b.id}
          contentContainerClassName="gap-2.5 px-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={bookingsQuery.isFetching && !bookingsQuery.isLoading}
              onRefresh={() => void bookingsQuery.refetch()}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item: b }) => (
            <Card className="gap-2.5 p-4">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text variant="heading" numberOfLines={1} className="shrink">
                  {b.professional.user.firstName} {b.professional.user.lastName}
                </Text>
                <StatusBadge map={bookingMeta} value={b.status} />
                {b.disputeStatus !== "NONE" ? (
                  <StatusBadge map={disputeMeta} value={b.disputeStatus} />
                ) : null}
              </View>

              <View className="gap-0.5">
                <Text variant="label" muted>
                  {b.space.name}
                </Text>
                <Text variant="label" muted>
                  {formatRange(b.startDatetime, b.endDatetime)}
                </Text>
                <Text variant="body" className="font-bold">
                  {formatMoney(b.totalAmount)}
                  {b.actualHours
                    ? ` · ${Number(b.actualHours).toFixed(1)} h de ${Number(b.bookedHours).toFixed(1)} h`
                    : ""}
                </Text>
              </View>

              {b.disputeStatus === "NONE" && b.status === "COMPLETED" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onPress={() => setDisputing(b)}
                >
                  Abrir disputa
                </Button>
              ) : null}
            </Card>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={CalendarClock}
              title={
                venues.length === 0 ? "Todavía no tenés locales" : "No hay reservas para este local"
              }
              description={
                venues.length === 0
                  ? "Publicá un local para empezar a recibir reservas."
                  : "Cuando un profesional alquile un espacio, va a aparecer acá."
              }
            />
          }
        />
      )}

      {disputing && venueId ? (
        <OpenDisputeSheet
          open
          onClose={() => setDisputing(null)}
          bookingId={disputing.id}
          venueId={venueId}
        />
      ) : null}
    </Screen>
  );
}
