import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CalendarClock } from "lucide-react-native";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { AppointmentCard } from "@/components/shared/appointment-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { Segmented } from "@/components/ui/segmented";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { appointmentsApi } from "@/lib/api/appointments";
import { colors } from "@/lib/theme";

const ACTIVE = ["REQUESTED", "LOCATION_PROPOSED", "RENEGOTIATING", "CONFIRMED", "IN_PROGRESS"];

type Tab = "activos" | "historial";

export default function AppointmentsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("activos");
  const query = useQuery({
    queryKey: ["appointments", "mine"],
    queryFn: () => appointmentsApi.mine(),
  });

  const all = query.data ?? [];
  const active = all
    .filter((a) => ACTIVE.includes(a.status))
    .sort((a, b) => +new Date(a.startDatetime) - +new Date(b.startDatetime));
  // El historial va del más reciente al más viejo: lo último que pasó es lo que se busca.
  const past = all
    .filter((a) => !ACTIVE.includes(a.status))
    .sort((a, b) => +new Date(b.startDatetime) - +new Date(a.startDatetime));

  const shown = tab === "activos" ? active : past;

  return (
    <Screen>
      <ScreenHeader title="Mis turnos" />

      <View className="px-4 pb-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "activos", label: "Activos", count: active.length },
            { value: "historial", label: "Historial" },
          ]}
        />
      </View>

      {query.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={4} />
        </View>
      ) : (
        <FlatList
          data={shown}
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
              title={
                item.professional
                  ? `${item.professional.user.firstName} ${item.professional.user.lastName}`
                  : "Tu turno"
              }
              subtitle={(item.services ?? []).map((s) => s.nameSnapshot).join(", ")}
              // Sólo mientras el cliente tiene que aceptar el lugar propuesto.
              deadline={item.status === "LOCATION_PROPOSED" ? item.clientResponseDeadline : null}
              onPress={() => router.push(`/(client)/appointment/${item.id}` as never)}
            />
          )}
          ListEmptyComponent={
            tab === "activos" ? (
              <EmptyState
                icon={CalendarClock}
                title="No tenés turnos activos"
                description="Buscá a tu profesional y pedí tu próximo turno."
              />
            ) : (
              <EmptyState
                title="Todavía no hay historial"
                description="Acá van a quedar tus turnos completados y cancelados."
              />
            )
          }
        />
      )}
    </Screen>
  );
}
