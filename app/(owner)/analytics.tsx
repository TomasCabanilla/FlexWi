import { useQuery } from "@tanstack/react-query";
import { Building2, CalendarClock, Clock3, Info, TrendingUp, Wallet } from "lucide-react-native";
import { View } from "react-native";
import { BarChart, DemandHeatmap } from "@/components/shared/bar-chart";
import { EmptyState, ErrorState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/request-role-card";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";
import { colors } from "@/lib/theme";

export default function OwnerAnalytics() {
  const query = useQuery({ queryKey: ["analytics", "owner"], queryFn: () => analyticsApi.owner() });
  const demandQuery = useQuery({
    queryKey: ["analytics", "owner", "demand"],
    queryFn: () => analyticsApi.ownerDemand(),
  });

  const a = query.data;

  const venueChart = (a?.venues ?? []).map((v) => ({ label: v.name, value: v.grossRevenue }));
  // El local que más factura, para nombrarlo en el panel: un ranking de uno solo se lee
  // más rápido que buscar la barra más larga del gráfico.
  const topVenue = (a?.venues ?? []).slice().sort((x, y) => y.grossRevenue - x.grossRevenue)[0];

  return (
    <Screen>
      <ScreenHeader title="Analíticas" description="Tus últimos 30 días." back />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => {
          void query.refetch();
          void demandQuery.refetch();
        }}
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
            {/* Lo que entró, arriba y en sólido. En el MVP no hay comisión sobre alquileres,
                así que el bruto ES lo que cobra el dueño: conviene decirlo acá y no al pie. */}
            <Card className="gap-4 border-primary bg-primary p-5">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <Wallet size={15} color={colors.primaryForeground} />
                    <Text variant="caption" className="text-primary-foreground" numberOfLines={1}>
                      INGRESOS POR ALQUILER
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    className="mt-1.5 text-[36px] font-bold leading-none tracking-tighter tabular-nums text-primary-foreground"
                  >
                    {formatMoney(a.grossRentalRevenue)}
                  </Text>
                  <Text variant="label" className="mt-1 text-primary-foreground">
                    sin comisión de plataforma: entra completo a tu cuenta
                  </Text>
                </View>

                <View className="size-12 items-center justify-center rounded-2xl bg-primary-foreground/20">
                  <TrendingUp size={24} color={colors.primaryForeground} />
                </View>
              </View>

              <View className="gap-2 rounded-xl bg-primary-foreground/15 p-3">
                <BreakdownRow
                  label="Reservas"
                  value={`${formatNumber(a.totalBookings)} ${a.totalBookings === 1 ? "reserva" : "reservas"}`}
                />
                <BreakdownRow label="Horas alquiladas" value={`${formatNumber(a.rentalHours)} h`} />
                <Separator className="bg-primary-foreground/30" />
                <BreakdownRow label="Ticket promedio" value={formatMoney(a.avgTicket)} strong />
              </View>
            </Card>

            <Section title="Tu operación">
              <View className="flex-row flex-wrap gap-2.5">
                <StatCard
                  label="Locales con actividad"
                  value={formatNumber(a.venues.length)}
                  hint={topVenue ? `Lidera ${topVenue.name}` : undefined}
                />
                <StatCard
                  label="Horas por reserva"
                  value={a.totalBookings > 0 ? (a.rentalHours / a.totalBookings).toFixed(1) : "—"}
                  hint="promedio del período"
                />
              </View>
            </Section>

            <Section
              title="Ingresos por local"
              action={
                a.venues.length > 0 ? <Badge tone="neutral">{`${a.venues.length}`}</Badge> : null
              }
            >
              {a.venues.length === 0 ? (
                <EmptyState
                  icon={Building2}
                  title="Todavía no hay ingresos para mostrar"
                  description="Cuando tus espacios empiecen a alquilarse vas a ver acá qué local rinde más."
                />
              ) : (
                <Card className="gap-3 p-4">
                  <View className="flex-row items-center gap-2">
                    <Building2 size={16} color={colors.primary} />
                    <Text variant="heading" className="flex-1">
                      Qué local rinde más
                    </Text>
                  </View>
                  <BarChart
                    data={venueChart}
                    formatValue={(n) => formatMoney(n, { compact: true })}
                  />
                  <Separator />
                  <View className="gap-2">
                    {a.venues.map((v) => (
                      <View key={v.venueId} className="flex-row items-center gap-2">
                        <Text variant="label" numberOfLines={1} className="flex-1 font-medium">
                          {v.name}
                        </Text>
                        <View className="flex-row items-center gap-1">
                          <CalendarClock size={12} color={colors.mutedForeground} />
                          <Text variant="label" muted>
                            {formatNumber(v.bookings)}
                          </Text>
                        </View>
                        <View className="flex-row items-center gap-1">
                          <Clock3 size={12} color={colors.mutedForeground} />
                          <Text variant="label" muted>
                            {formatNumber(v.rentalHours)} h
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </Card>
              )}
            </Section>

            <Section title="Horarios de mayor demanda">
              <Card className="gap-3 p-4">
                <View className="flex-row items-center gap-2">
                  <Clock3 size={16} color={colors.primary} />
                  <Text variant="heading" className="flex-1">
                    Cuándo te buscan
                  </Text>
                </View>
                <Text variant="label" muted>
                  Cuanto más intenso el color, más reservas hubo en esa franja. Sirve para decidir
                  dónde poner una promo.
                </Text>
                <DemandHeatmap buckets={demandQuery.data?.buckets ?? []} />
              </Card>
            </Section>

            <Card className="flex-row items-start gap-2.5 p-4">
              <Info size={16} color={colors.primary} style={{ marginTop: 2 }} />
              <Text variant="label" muted className="flex-1">
                Los ingresos son el bruto del alquiler. En el MVP la plataforma no cobra comisión
                sobre los alquileres, así que lo que ves es lo que entra a tu cuenta.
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
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-3 w-48" />
          </View>
          <Skeleton className="size-12 rounded-2xl" />
        </View>
        <Skeleton className="h-24 w-full rounded-xl" />
      </View>
      <View className="flex-row gap-2.5">
        <Skeleton className="h-[84px] flex-1 rounded-2xl" />
        <Skeleton className="h-[84px] flex-1 rounded-2xl" />
      </View>
      <Skeleton className="h-44 w-full rounded-2xl" />
      <Skeleton className="h-52 w-full rounded-2xl" />
    </View>
  );
}
