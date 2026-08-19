import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";
import { BarChart } from "@/components/shared/bar-chart";
import { StatCard } from "@/components/shared/request-role-card";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import { appointmentMeta } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";

export default function ProfessionalAnalytics() {
  const query = useQuery({
    queryKey: ["analytics", "professional"],
    queryFn: () => analyticsApi.professional(),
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

  const chartData = a.byStatus.map((s) => ({
    label: appointmentMeta[s.status]?.label ?? s.status,
    value: s.count,
  }));

  return (
    <Screen>
      <ScreenHeader title="Analíticas" description="Últimos 30 días." back />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
      >
        <View className="flex-row flex-wrap gap-2.5">
          <StatCard label="Turnos completados" value={formatNumber(a.completedAppointments)} />
          <StatCard
            label="Facturación bruta"
            value={formatMoney(a.grossServiceValue, { compact: true })}
          />
        </View>

        <View className="flex-row flex-wrap gap-2.5">
          <StatCard
            label="Comisión estimada"
            value={formatMoney(a.estimatedCommission, { compact: true })}
            hint={`${(a.commissionRate * 100).toFixed(0)}% de tus servicios`}
          />
          <StatCard label="Neto estimado" value={formatMoney(a.estimatedNet, { compact: true })} />
        </View>

        <View className="flex-row flex-wrap gap-2.5">
          <StatCard
            label="Rating"
            value={a.averageRating.toFixed(1)}
            hint={`${a.totalReviews} reseñas`}
          />
          <StatCard label="Tasa de no-show" value={`${(a.noShowRate * 100).toFixed(1)}%`} />
        </View>

        <Section title="Turnos por estado">
          <Card className="p-4">
            <BarChart data={chartData} />
          </Card>
        </Section>

        <Text variant="label" muted>
          La comisión estimada es la que retiene la plataforma sobre los servicios completados. El
          alquiler de espacios se paga aparte y no entra en este cálculo.
        </Text>
      </ScreenScroll>
    </Screen>
  );
}
