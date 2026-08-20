import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesColumn, Info, TrendingUp, Wallet } from "lucide-react-native";
import { View } from "react-native";
import { BarChart } from "@/components/shared/bar-chart";
import { ErrorState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/request-role-card";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { appointmentMeta, commissionTierLabels } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";
import { colors } from "@/lib/theme";

export default function ProfessionalAnalytics() {
  const query = useQuery({
    queryKey: ["analytics", "professional"],
    queryFn: () => analyticsApi.professional(),
  });

  const a = query.data;

  const chartData = (a?.byStatus ?? []).map((s) => ({
    label: appointmentMeta[s.status]?.label ?? s.status,
    value: s.count,
  }));

  return (
    <Screen>
      <ScreenHeader title="Analíticas" description="Tus últimos 30 días." back />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
        contentClassName="gap-6"
      >
        {query.isLoading ? (
          <AnalyticsSkeleton />
        ) : query.isError || !a ? (
          <ErrorState
            message="No pudimos cargar tus analíticas."
            onRetry={() => void query.refetch()}
          />
        ) : (
          <>
            {/* El neto arriba y en sólido: de todos los números de la pantalla, es el que
                contesta la pregunta con la que se entra ("¿cuánto me quedó?"). */}
            <Card className="gap-4 border-primary bg-primary p-5">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <Wallet size={15} color={colors.primaryForeground} />
                    <Text variant="caption" className="text-primary-foreground" numberOfLines={1}>
                      NETO ESTIMADO
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    className="mt-1.5 text-[36px] font-bold leading-none tracking-tighter tabular-nums text-primary-foreground"
                  >
                    {formatMoney(a.estimatedNet)}
                  </Text>
                  <Text variant="label" className="mt-1 text-primary-foreground">
                    después de la comisión de la plataforma
                  </Text>
                </View>

                <View className="size-12 items-center justify-center rounded-2xl bg-primary-foreground/20">
                  <TrendingUp size={24} color={colors.primaryForeground} />
                </View>
              </View>

              {/* De dónde sale ese neto: bruto menos comisión, en el mismo bloque. Separar
                  los tres números en tarjetas sueltas obliga a hacer la cuenta a mano. */}
              <View className="gap-2 rounded-xl bg-primary-foreground/15 p-3">
                <BreakdownRow label="Facturación bruta" value={formatMoney(a.grossServiceValue)} />
                <BreakdownRow
                  label={`Comisión (${(a.commissionRate * 100).toFixed(0)}%)`}
                  value={`− ${formatMoney(a.estimatedCommission)}`}
                />
                <Separator className="bg-primary-foreground/30" />
                <BreakdownRow label="Te queda" value={formatMoney(a.estimatedNet)} strong />
              </View>
            </Card>

            <Section title="Tu actividad">
              <View className="gap-2.5">
                <View className="flex-row flex-wrap gap-2.5">
                  <StatCard
                    label="Turnos completados"
                    value={formatNumber(a.completedAppointments)}
                  />
                  <StatCard
                    label="Rating"
                    value={a.averageRating > 0 ? a.averageRating.toFixed(1) : "—"}
                    hint={`${a.totalReviews} ${a.totalReviews === 1 ? "reseña" : "reseñas"}`}
                  />
                </View>
                <View className="flex-row flex-wrap gap-2.5">
                  <StatCard
                    label="Tasa de no-show"
                    value={`${(a.noShowRate * 100).toFixed(1)}%`}
                    hint={
                      a.noShowRate > 0.1 ? "Alta: revisá tus recordatorios" : "Dentro de lo normal"
                    }
                  />
                  <StatCard
                    label="Tu tramo de comisión"
                    value={commissionTierLabels[a.commissionTier] ?? a.commissionTier}
                    hint={`${(a.commissionRate * 100).toFixed(0)}% por servicio`}
                  />
                </View>
              </View>
            </Section>

            <Section
              title="Turnos por estado"
              action={
                chartData.length > 0 ? (
                  <Badge tone="neutral">
                    {formatNumber(chartData.reduce((acc, d) => acc + d.value, 0))}
                  </Badge>
                ) : null
              }
            >
              <Card className="gap-3 p-4">
                <View className="flex-row items-center gap-2">
                  <ChartNoAxesColumn size={16} color={colors.primary} />
                  <Text variant="heading" className="flex-1">
                    Cómo terminaron
                  </Text>
                </View>
                <BarChart data={chartData} />
              </Card>
            </Section>

            {/* Fin de pantalla: la aclaración de qué NO entra en estos números. */}
            <Card className="flex-row items-start gap-2.5 p-4">
              <Info size={16} color={colors.primary} style={{ marginTop: 2 }} />
              <Text variant="label" muted className="flex-1">
                La comisión estimada es la que retiene la plataforma sobre los servicios
                completados. El alquiler de espacios se paga aparte y no entra en este cálculo.
              </Text>
            </Card>
          </>
        )}
      </ScreenScroll>
    </Screen>
  );
}

/** Fila del desglose dentro del panel primario: etiqueta a la izquierda, número a la derecha. */
function BreakdownRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text
        variant="label"
        numberOfLines={1}
        className={
          strong ? "flex-1 font-semibold text-primary-foreground" : "flex-1 text-primary-foreground"
        }
      >
        {label}
      </Text>
      <Text
        variant="label"
        numberOfLines={1}
        className={
          strong
            ? "font-bold tabular-nums text-primary-foreground"
            : "font-semibold tabular-nums text-primary-foreground"
        }
      >
        {value}
      </Text>
    </View>
  );
}

/** Misma geometría que el contenido real, para que la pantalla no salte al llegar los datos. */
function AnalyticsSkeleton() {
  return (
    <View className="gap-6">
      <View className="gap-4 rounded-2xl border border-border bg-card p-5">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-3 w-44" />
          </View>
          <Skeleton className="size-12 rounded-2xl" />
        </View>
        <Skeleton className="h-24 w-full rounded-xl" />
      </View>
      <View className="gap-2.5">
        <View className="flex-row gap-2.5">
          <Skeleton className="h-[84px] flex-1 rounded-2xl" />
          <Skeleton className="h-[84px] flex-1 rounded-2xl" />
        </View>
        <View className="flex-row gap-2.5">
          <Skeleton className="h-[84px] flex-1 rounded-2xl" />
          <Skeleton className="h-[84px] flex-1 rounded-2xl" />
        </View>
      </View>
      <Skeleton className="h-40 w-full rounded-2xl" />
    </View>
  );
}
