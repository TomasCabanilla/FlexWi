import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";
import { BarChart, DemandHeatmap } from "@/components/shared/bar-chart";
import { StatCard } from "@/components/shared/request-role-card";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";

export default function OwnerAnalytics() {
  const query = useQuery({ queryKey: ["analytics", "owner"], queryFn: () => analyticsApi.owner() });
  const demandQuery = useQuery({
    queryKey: ["analytics", "owner", "demand"],
    queryFn: () => analyticsApi.ownerDemand(),
  });

  if (query.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Analíticas" back />
        <ScreenLoader />
      </Screen>
    );
  }

  const a = query.data;
  if (!a) return null;

  const venueChart = a.venues.map((v) => ({ label: v.name, value: v.grossRevenue }));

  return (
    <Screen>
      <ScreenHeader title="Analíticas" description="Últimos 30 días." back />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => {
          void query.refetch();
          void demandQuery.refetch();
        }}
      >
        <View className="flex-row flex-wrap gap-2.5">
          <StatCard label="Reservas" value={formatNumber(a.totalBookings)} />
          <StatCard
            label="Ingresos brutos"
            value={formatMoney(a.grossRentalRevenue, { compact: true })}
          />
        </View>
        <View className="flex-row flex-wrap gap-2.5">
          <StatCard label="Horas alquiladas" value={formatNumber(a.rentalHours)} />
          <StatCard label="Ticket promedio" value={formatMoney(a.avgTicket, { compact: true })} />
        </View>

        <Section title="Ingresos por local">
          <Card className="p-4">
            <BarChart data={venueChart} formatValue={(n) => formatMoney(n, { compact: true })} />
          </Card>
        </Section>

        <Section title="Horarios de mayor demanda">
          <Card className="gap-3 p-4">
            <Text variant="label" muted>
              Cuanto más intenso el color, más reservas hubo en esa franja.
            </Text>
            <DemandHeatmap buckets={demandQuery.data?.buckets ?? []} />
          </Card>
        </Section>

        <Text variant="label" muted>
          Los ingresos son el bruto del alquiler. En el MVP la plataforma no cobra comisión sobre
          los alquileres, así que lo que ves es lo que entra a tu cuenta.
        </Text>
      </ScreenScroll>
    </Screen>
  );
}
