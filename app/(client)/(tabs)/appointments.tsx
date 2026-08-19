import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CalendarClock, ChevronRight, MapPin } from "lucide-react-native";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { StatusBadge, appointmentMeta } from "@/components/shared/status-badge";
import { PressableCard } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { appointmentsApi } from "@/lib/api/appointments";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { Appointment } from "@/lib/api/types";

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
            <AppointmentRow
              appt={item}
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

function AppointmentRow({ appt, onPress }: { appt: Appointment; onPress: () => void }) {
  const when = new Date(appt.startDatetime).toLocaleString("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <PressableCard onPress={onPress} className="flex-row items-center gap-3 p-4">
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <Text variant="heading" numberOfLines={1} className="flex-1">
            {appt.professional
              ? `${appt.professional.user.firstName} ${appt.professional.user.lastName}`
              : "Tu turno"}
          </Text>
          <StatusBadge map={appointmentMeta} value={appt.status} />
        </View>

        <Text variant="label" muted>
          {when} · {appt.totalDurationMin} min
        </Text>

        {appt.proposedVenue ? (
          <View className="flex-row items-center gap-1">
            <MapPin size={12} color={colors.mutedForeground} />
            <Text variant="label" muted numberOfLines={1} className="flex-1">
              {appt.proposedVenue.name}
            </Text>
          </View>
        ) : null}

        <Text variant="label" className="font-semibold">
          {formatMoney(appt.totalAmount)}
        </Text>
      </View>

      <ChevronRight size={18} color={colors.mutedForeground} />
    </PressableCard>
  );
}
