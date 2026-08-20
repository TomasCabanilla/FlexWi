import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  ChartNoAxesColumn,
  Clock,
  DollarSign,
  FileCheck2,
  Gavel,
  Plus,
} from "lucide-react-native";
import { View } from "react-native";
import { OnboardOwner } from "@/components/owner/onboard-owner";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenLoader, ScreenScroll, Section } from "@/components/shared/screen";
import { StatusBadge, bookingMeta } from "@/components/shared/status-badge";
import { TopBar } from "@/components/shared/top-bar";
import { Button } from "@/components/ui/button";
import { Card, PressableCard } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { analyticsApi } from "@/lib/api/analytics";
import { ownersApi, venuesApi } from "@/lib/api/venues";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney, formatNumber, formatTime } from "@/lib/format";
import { colors } from "@/lib/theme";

export default function OwnerHome() {
  const { user } = useAuth();
  const router = useRouter();

  const profileQuery = useQuery({
    queryKey: ["owner", "me"],
    queryFn: () => ownersApi.myProfile(),
    retry: false,
  });
  const enabled = !!profileQuery.data;

  const venuesQuery = useQuery({
    queryKey: ["venues", "mine"],
    queryFn: () => venuesApi.listMine(),
    enabled,
  });
  const analyticsQuery = useQuery({
    queryKey: ["analytics", "owner"],
    queryFn: () => analyticsApi.owner(),
    enabled,
  });

  const venues = venuesQuery.data ?? [];
  const firstVenueId = venues[0]?.id;

  // Reservas del primer local: "qué pasa hoy en mi local" sin pedir otra pantalla.
  const bookingsQuery = useQuery({
    queryKey: ["venue", firstVenueId, "bookings"],
    queryFn: () => venuesApi.listBookings(firstVenueId as string),
    enabled: !!firstVenueId,
  });

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <ScreenLoader />
      </Screen>
    );
  }
  if (profileQuery.isError || !profileQuery.data) return <OnboardOwner />;

  const today = new Date().toDateString();
  const bookings = bookingsQuery.data ?? [];
  const todayBookings = bookings
    .filter((b) => new Date(b.startDatetime).toDateString() === today && b.status !== "CANCELLED")
    .sort((a, b) => +new Date(a.startDatetime) - +new Date(b.startDatetime));
  const openDisputes = bookings.filter((b) => b.disputeStatus === "OPEN").length;
  const a = analyticsQuery.data;

  return (
    <Screen>
      <TopBar basePath="/(owner)" />

      <ScreenScroll
        refreshing={venuesQuery.isFetching && !venuesQuery.isLoading}
        onRefresh={() => {
          void venuesQuery.refetch();
          void bookingsQuery.refetch();
          void analyticsQuery.refetch();
        }}
        contentClassName="pt-1"
      >
        <View>
          <Text variant="display">Hola, {user?.firstName ?? ""}</Text>
          <Text variant="body" muted className="mt-1">
            {profileQuery.data.businessName}
          </Text>
        </View>

        {openDisputes > 0 ? (
          <PressableCard
            onPress={() => router.push("/(owner)/bookings" as never)}
            className="flex-row items-center gap-3 border-destructive/40 bg-destructive/5 p-4"
          >
            <View className="size-10 items-center justify-center rounded-xl bg-destructive">
              <Gavel size={20} color={colors.primaryForeground} />
            </View>
            <View className="min-w-0 flex-1">
              <Text variant="body" className="font-semibold">
                {openDisputes === 1
                  ? "Tenés una disputa abierta"
                  : `${openDisputes} disputas abiertas`}
              </Text>
              <Text variant="label" muted>
                Revisala antes de que la resuelva la plataforma
              </Text>
            </View>
            <ArrowRight size={16} color={colors.mutedForeground} />
          </PressableCard>
        ) : null}

        <Section title="Hoy en tu local">
          {bookingsQuery.isLoading ? (
            <CardListSkeleton rows={2} />
          ) : todayBookings.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Sin reservas para hoy"
              description="Revisá que tus espacios tengan horarios cargados."
            />
          ) : (
            todayBookings.slice(0, 4).map((b) => (
              <Card key={b.id} className="flex-row items-start justify-between gap-3 p-3.5">
                <View className="min-w-0 flex-1">
                  <Text variant="body" numberOfLines={1} className="font-semibold">
                    {b.professional.user.firstName} {b.professional.user.lastName}
                  </Text>
                  <View className="mt-0.5 flex-row items-center gap-1">
                    <Clock size={12} color={colors.mutedForeground} />
                    <Text variant="label" muted numberOfLines={1} className="flex-1">
                      {formatTime(b.startDatetime)}–{formatTime(b.endDatetime)} · {b.space.name}
                    </Text>
                  </View>
                </View>
                <View className="items-end gap-1">
                  <Text variant="body" className="font-bold">
                    {formatMoney(b.totalAmount)}
                  </Text>
                  <StatusBadge map={bookingMeta} value={b.status} />
                </View>
              </Card>
            ))
          )}
        </Section>

        <Section title="Últimos 30 días">
          <View className="flex-row gap-2.5">
            <Tile
              icon={DollarSign}
              value={formatMoney(a?.grossRentalRevenue ?? 0, { compact: true })}
              label="ingresos"
            />
            <Tile
              icon={CalendarClock}
              value={formatNumber(a?.totalBookings ?? 0)}
              label="reservas"
            />
            <Tile icon={Clock} value={formatNumber(a?.rentalHours ?? 0)} label="horas" />
          </View>
          <Button variant="outline" onPress={() => router.push("/(owner)/analytics" as never)}>
            <Text variant="label" className="font-semibold">
              Ver analíticas completas
            </Text>
            <ArrowRight size={14} color={colors.foreground} />
          </Button>
        </Section>

        <Section
          title="Mis locales"
          action={
            <Button
              size="sm"
              variant="ghost"
              onPress={() => router.push("/(owner)/venues" as never)}
            >
              <Text variant="label" className="font-semibold text-primary">
                Gestionar
              </Text>
            </Button>
          }
        >
          {venues.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Todavía no publicaste ningún local"
              description="Publicá tu primer espacio y empezá a recibir reservas."
              action={
                <Button onPress={() => router.push("/(owner)/venue/new" as never)}>
                  <Plus size={16} color={colors.primaryForeground} />
                  <Text variant="label" className="font-semibold text-primary-foreground">
                    Crear local
                  </Text>
                </Button>
              }
            />
          ) : (
            venues.slice(0, 3).map((v) => (
              <PressableCard
                key={v.id}
                onPress={() => router.push(`/(owner)/venue/${v.id}` as never)}
                className="flex-row items-center gap-3 p-3.5"
              >
                <View className="size-10 items-center justify-center rounded-xl bg-accent">
                  <Building2 size={18} color={colors.accentForeground} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text variant="body" numberOfLines={1} className="font-semibold">
                    {v.name}
                  </Text>
                  <Text variant="label" muted numberOfLines={1}>
                    {v.address}, {v.city}
                  </Text>
                </View>
                <ArrowRight size={16} color={colors.mutedForeground} />
              </PressableCard>
            ))
          )}
        </Section>

        <Section title="Más">
          <View className="flex-row flex-wrap gap-2.5">
            <PressableCard
              onPress={() => router.push("/(owner)/analytics" as never)}
              className="min-w-[30%] flex-1 items-center gap-1.5 p-3.5"
            >
              <ChartNoAxesColumn size={20} color={colors.primary} />
              <Text variant="label" className="font-medium">
                Analíticas
              </Text>
            </PressableCard>
            <PressableCard
              onPress={() => router.push("/(owner)/documents" as never)}
              className="min-w-[30%] flex-1 items-center gap-1.5 p-3.5"
            >
              <FileCheck2 size={20} color={colors.primary} />
              <Text variant="label" className="font-medium">
                Documentos
              </Text>
            </PressableCard>
            <PressableCard
              onPress={() => router.push("/(owner)/bookings" as never)}
              className="min-w-[30%] flex-1 items-center gap-1.5 p-3.5"
            >
              <Gavel size={20} color={colors.primary} />
              <Text variant="label" className="font-medium">
                Disputas
              </Text>
            </PressableCard>
          </View>
        </Section>
      </ScreenScroll>
    </Screen>
  );
}

/**
 * Métrica del resumen.
 *
 * Misma forma que el `Tile` del inicio del profesional: el número primero y grande, el
 * ícono chico al lado de la etiqueta. Con el ícono arriba en primario pesaba igual que la
 * cifra y la tarjeta se leía como una decoración, no como un dato.
 */
function Tile({
  icon: Icon,
  value,
  label,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  value: string;
  label: string;
}) {
  return (
    <Card className="flex-1 gap-1 px-3 py-3.5">
      <Text
        numberOfLines={1}
        className="text-[24px] font-bold leading-none tracking-tighter tabular-nums text-foreground"
      >
        {value}
      </Text>
      <View className="flex-row items-center gap-1">
        <Icon size={13} color={colors.mutedForeground} />
        <Text variant="label" muted numberOfLines={1} className="flex-1">
          {label}
        </Text>
      </View>
    </Card>
  );
}
