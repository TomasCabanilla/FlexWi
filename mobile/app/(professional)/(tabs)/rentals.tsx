import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { LogIn, LogOut, MapPin, Timer, X } from "lucide-react-native";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { ExtendRentalSheet } from "@/components/professional/extend-rental-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { StatusBadge, bookingMeta } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSheet } from "@/components/ui/sheet";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";
import { formatMoney, formatRange } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { SpaceBooking } from "@/lib/api/types";

/**
 * Mis bloques de alquiler.
 *
 * El check-out lo dispara el profesional (el dueño no puede inflarlo) y si se olvida, el
 * backend cierra el bloque automáticamente al final. Por eso el botón de check-out es la
 * acción principal cuando hay un bloque en curso: es plata que se cobra por tiempo real.
 */
export default function ProfessionalRentals() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const query = useQuery({ queryKey: ["rentals", "mine"], queryFn: () => rentalsApi.mine() });

  const [extending, setExtending] = useState<SpaceBooking | null>(null);
  const [cancelling, setCancelling] = useState<SpaceBooking | null>(null);

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
  }

  const checkIn = useMutation({
    mutationFn: (id: string) => rentalsApi.checkIn(id),
    onSuccess: () => {
      toast.success("Check-in registrado");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const checkOut = useMutation({
    mutationFn: (id: string) => rentalsApi.checkOut(id),
    onSuccess: () => {
      toast.success("Check-out registrado", "Se cobra por el tiempo real de uso.");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => rentalsApi.cancel(id),
    onSuccess: () => {
      toast.success("Reserva cancelada");
      setCancelling(null);
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  // Primero lo que está pasando ahora, después lo que viene, y al final el historial.
  const order: Record<string, number> = { IN_PROGRESS: 0, CONFIRMED: 1, HELD: 2 };
  const items = [...(query.data ?? [])].sort((a, b) => {
    const oa = order[a.status] ?? 3;
    const ob = order[b.status] ?? 3;
    if (oa !== ob) return oa - ob;
    return +new Date(a.startDatetime) - +new Date(b.startDatetime);
  });

  return (
    <Screen>
      <ScreenHeader title="Mis bloques" description="Espacios que reservaste, con o sin cliente." />

      {query.isLoading ? (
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
              refreshing={query.isFetching && !query.isLoading}
              onRefresh={() => void query.refetch()}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item: b }) => (
            <Card className="gap-3 p-4">
              <View className="flex-row items-start justify-between gap-2">
                <Text variant="heading" numberOfLines={1} className="flex-1">
                  {b.space?.venue.name ?? "Espacio"}
                </Text>
                <StatusBadge map={bookingMeta} value={b.status} />
              </View>

              {b.space ? (
                <View className="flex-row items-start gap-1.5">
                  <MapPin size={13} color={colors.mutedForeground} style={{ marginTop: 2 }} />
                  <Text variant="label" muted className="flex-1">
                    {b.space.name} — {b.space.venue.address}
                  </Text>
                </View>
              ) : null}

              <View className="gap-0.5">
                <Text variant="label" muted>
                  {formatRange(b.startDatetime, b.endDatetime)}
                </Text>
                <Text variant="body" className="font-bold">
                  {formatMoney(b.totalAmount)}
                  {b.actualHours ? ` · ${Number(b.actualHours).toFixed(1)} h reales` : ""}
                </Text>
              </View>

              {b.status === "CONFIRMED" ? (
                <View className="flex-row gap-2">
                  <Button
                    className="flex-1"
                    loading={checkIn.isPending && checkIn.variables === b.id}
                    onPress={() => checkIn.mutate(b.id)}
                  >
                    <LogIn size={15} color={colors.primaryForeground} />
                    <Text variant="label" className="font-semibold text-primary-foreground">
                      Check-in
                    </Text>
                  </Button>
                  <Button variant="outline" onPress={() => setCancelling(b)}>
                    <X size={15} color={colors.foreground} />
                    <Text variant="label" className="font-semibold">
                      Cancelar
                    </Text>
                  </Button>
                </View>
              ) : null}

              {b.status === "IN_PROGRESS" ? (
                <View className="flex-row gap-2">
                  <Button
                    className="flex-1"
                    loading={checkOut.isPending && checkOut.variables === b.id}
                    onPress={() => checkOut.mutate(b.id)}
                  >
                    <LogOut size={15} color={colors.primaryForeground} />
                    <Text variant="label" className="font-semibold text-primary-foreground">
                      Check-out
                    </Text>
                  </Button>
                  <Button variant="outline" onPress={() => setExtending(b)}>
                    Extender
                  </Button>
                </View>
              ) : null}
            </Card>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={Timer}
              title="Todavía no alquilaste ningún espacio"
              description="Buscá un lugar disponible y reservá tu primer bloque."
              action={
                <Button
                  variant="outline"
                  onPress={() => router.push("/(professional)/spaces" as never)}
                >
                  Buscar espacios
                </Button>
              }
            />
          }
        />
      )}

      {extending ? (
        <ExtendRentalSheet
          open
          onClose={() => setExtending(null)}
          bookingId={extending.id}
          currentEnd={extending.endDatetime}
          pricePerHour={extending.pricePerHour}
        />
      ) : null}

      <ConfirmSheet
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id)}
        loading={cancel.isPending}
        title="¿Cancelar la reserva?"
        description="El espacio queda libre para otro profesional y perdés el bloque."
        confirmLabel="Sí, cancelar"
        destructive
      />
    </Screen>
  );
}
