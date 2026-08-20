import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Inbox } from "lucide-react-native";
import { FlatList, RefreshControl, View } from "react-native";
import { AppointmentCard } from "@/components/shared/appointment-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { appointmentsApi } from "@/lib/api/appointments";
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
            <AppointmentCard
              appt={item}
              title={item.client?.user.firstName ?? "Cliente"}
              subtitle={(item.services ?? []).map((s) => s.nameSnapshot).join(", ")}
              // La ventana del profesional para elegir local: si vence, el turno se cae.
              deadline={item.proResponseDeadline}
              onPress={() => router.push(`/(professional)/appointment/${item.id}` as never)}
            />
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
