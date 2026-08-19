import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ChevronRight, Inbox } from "lucide-react-native";
import { FlatList, RefreshControl, View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { StatusBadge, appointmentMeta } from "@/components/shared/status-badge";
import { PressableCard } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { appointmentsApi } from "@/lib/api/appointments";
import { formatDateTime, formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";

/**
 * Solicitudes entrantes. El backend devuelve las que están esperando una decisión del
 * profesional; el orden es por vencimiento porque lo que importa es no dejar caer ninguna.
 */
export default function IncomingAppointments() {
  const router = useRouter();
  const query = useQuery({
    queryKey: ["appointments", "incoming"],
    queryFn: () => appointmentsApi.incoming(),
  });

  const items = [...(query.data ?? [])].sort(
    (a, b) => +new Date(a.proResponseDeadline) - +new Date(b.proResponseDeadline),
  );

  return (
    <Screen>
      <ScreenHeader
        title="Solicitudes"
        description="Clientes esperando que elijas dónde atenderlos."
      />

      {query.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={4} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(a) => a.id}
          contentContainerClassName="gap-2.5 px-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={query.isFetching && !query.isLoading}
              onRefresh={() => void query.refetch()}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item }) => (
            <PressableCard
              onPress={() => router.push(`/(professional)/appointment/${item.id}` as never)}
              className="flex-row items-center gap-3 p-4"
            >
              <View className="min-w-0 flex-1 gap-1">
                <View className="flex-row items-center gap-2">
                  <Text variant="heading" numberOfLines={1} className="flex-1">
                    {item.client?.user.firstName ?? "Cliente"}
                  </Text>
                  <StatusBadge map={appointmentMeta} value={item.status} />
                </View>
                <Text variant="label" muted>
                  {formatDateTime(item.startDatetime)} · {item.totalDurationMin} min
                </Text>
                <Text variant="label" muted numberOfLines={1}>
                  {(item.services ?? []).map((s) => s.nameSnapshot).join(", ")}
                </Text>
                <Text variant="label" className="font-semibold">
                  {formatMoney(item.totalAmount)}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </PressableCard>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={Inbox}
              title="No tenés solicitudes pendientes"
              description="Cuando un cliente te pida turno, va a aparecer acá."
            />
          }
        />
      )}
    </Screen>
  );
}
