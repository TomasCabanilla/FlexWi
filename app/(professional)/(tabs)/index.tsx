import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import {
  ArrowRight,
  BadgePercent,
  ChartNoAxesColumn,
  ClipboardList,
  Copy,
  FileCheck2,
  Gift,
  LogIn,
  LogOut,
  Star,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { OnboardProfessional } from "@/components/professional/onboard-professional";
import { Screen, ScreenLoader, ScreenScroll, Section } from "@/components/shared/screen";
import { TopBar } from "@/components/shared/top-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PressableCard } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { analyticsApi } from "@/lib/api/analytics";
import { appointmentsApi } from "@/lib/api/appointments";
import { professionalsApi } from "@/lib/api/professionals";
import { rentalsApi } from "@/lib/api/rentals";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney, formatTime } from "@/lib/format";
import { colors } from "@/lib/theme";

export default function ProfessionalHome() {
  const { user } = useAuth();
  const router = useRouter();

  const profileQuery = useQuery({
    queryKey: ["professional", "me"],
    queryFn: () => professionalsApi.myProfile(),
    retry: false,
  });
  const enabled = !!profileQuery.data;

  const incomingQuery = useQuery({
    queryKey: ["appointments", "incoming"],
    queryFn: () => appointmentsApi.incoming(),
    enabled,
  });
  const rentalsQuery = useQuery({
    queryKey: ["rentals", "mine"],
    queryFn: () => rentalsApi.mine(),
    enabled,
  });
  const analyticsQuery = useQuery({
    queryKey: ["analytics", "professional"],
    queryFn: () => analyticsApi.professional(),
    enabled,
  });

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <ScreenLoader />
      </Screen>
    );
  }
  // 404 en /professionals/me = tiene el rol pero todavía no creó el perfil.
  if (profileQuery.isError || !profileQuery.data) return <OnboardProfessional />;

  const profile = profileQuery.data;
  const pending = incomingQuery.data?.length ?? 0;
  const rentals = rentalsQuery.data ?? [];
  const inProgress = rentals.find((r) => r.status === "IN_PROGRESS");
  const nextRental = rentals
    .filter((r) => r.status === "CONFIRMED" && new Date(r.startDatetime) > new Date())
    .sort((a, b) => +new Date(a.startDatetime) - +new Date(b.startDatetime))[0];

  const publicUrl = `flexwi.com/pro/${profile.publicSlug}`;
  const a = analyticsQuery.data;

  async function copyLink() {
    await Clipboard.setStringAsync(`https://${publicUrl}`);
    toast.success("Link copiado", "Compartilo con tus clientes.");
  }

  return (
    <Screen>
      <TopBar basePath="/(professional)" />

      <ScreenScroll
        refreshing={rentalsQuery.isFetching && !rentalsQuery.isLoading}
        onRefresh={() => {
          void incomingQuery.refetch();
          void rentalsQuery.refetch();
          void analyticsQuery.refetch();
        }}
        contentClassName="pt-1"
      >
        <View>
          <Text variant="display">Hola, {user?.firstName ?? ""}</Text>
          <Pressable
            onPress={() => void copyLink()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Copiar tu link público"
            className="mt-1 min-h-9 flex-row items-center gap-1.5"
          >
            <Text variant="label" muted>
              Tu link:
            </Text>
            <Text variant="label" className="font-semibold">
              {publicUrl}
            </Text>
            <Copy size={14} color={colors.mutedForeground} />
          </Pressable>
        </View>

        {/* Lo urgente primero: bloque en curso o solicitudes esperando respuesta. */}
        {inProgress ? (
          <PressableCard
            onPress={() => router.push("/(professional)/rentals" as never)}
            className="flex-row items-center gap-3 border-success/40 bg-success/5 p-4"
          >
            {/* Blanco explícito: success-foreground está calibrado para el tinte, no para el sólido. */}
            <View className="size-10 items-center justify-center rounded-xl bg-success">
              <LogOut size={20} color={colors.primaryForeground} />
            </View>
            <View className="min-w-0 flex-1">
              <Text variant="body" className="font-semibold">
                Tenés un bloque en curso
              </Text>
              <Text variant="label" muted numberOfLines={1}>
                {inProgress.space?.venue.name} · termina {formatTime(inProgress.endDatetime)}
              </Text>
            </View>
            <ArrowRight size={16} color={colors.mutedForeground} />
          </PressableCard>
        ) : null}

        {pending > 0 ? (
          <PressableCard
            onPress={() => router.push("/(professional)/appointments" as never)}
            className="flex-row items-center gap-3 border-primary/40 bg-accent/50 p-4"
          >
            <View className="size-10 items-center justify-center rounded-xl bg-primary">
              <ClipboardList size={20} color={colors.primaryForeground} />
              <View className="absolute -right-1.5 -top-1.5 size-5 items-center justify-center rounded-full bg-destructive">
                <Text className="text-[10px] font-bold text-destructive-foreground">{pending}</Text>
              </View>
            </View>
            <View className="min-w-0 flex-1">
              <Text variant="body" className="font-semibold">
                {pending === 1
                  ? "Un cliente te está esperando"
                  : `${pending} clientes te están esperando`}
              </Text>
              <Text variant="label" muted>
                {pending === 1
                  ? "Elegí dónde atenderlo antes de que venza"
                  : "Elegí dónde atenderlos antes de que venzan"}
              </Text>
            </View>
            <ArrowRight size={16} color={colors.mutedForeground} />
          </PressableCard>
        ) : null}

        {nextRental ? (
          <PressableCard
            onPress={() => router.push("/(professional)/rentals" as never)}
            className="flex-row items-center gap-3 p-4"
          >
            <View className="size-10 items-center justify-center rounded-xl bg-accent">
              <LogIn size={20} color={colors.accentForeground} />
            </View>
            <View className="min-w-0 flex-1">
              <Text variant="label" muted>
                Tu próximo bloque
              </Text>
              <Text variant="body" numberOfLines={1} className="font-semibold">
                {nextRental.space?.venue.name} · {formatTime(nextRental.startDatetime)}
              </Text>
            </View>
            <ArrowRight size={16} color={colors.mutedForeground} />
          </PressableCard>
        ) : null}

        <Section title="Últimos 30 días">
          <View className="flex-row gap-2.5">
            <Tile
              icon={ClipboardList}
              value={String(a?.completedAppointments ?? 0)}
              label="turnos"
            />
            <Tile
              icon={ChartNoAxesColumn}
              value={formatMoney(a?.estimatedNet ?? 0, { compact: true })}
              label="neto"
            />
            <Tile
              icon={Star}
              value={(a?.averageRating ?? 0).toFixed(1)}
              label={`${a?.totalReviews ?? 0} reseñas`}
            />
          </View>
        </Section>

        <Section title="Tu perfil público">
          <Card className="gap-3 p-4">
            <View className="flex-row items-center justify-between gap-3">
              <View className="min-w-0 flex-1">
                <Text variant="heading">{profile.displayName ?? user?.firstName}</Text>
                {profile.isVerified ? (
                  <Badge tone="success" className="mt-1">
                    Verificado
                  </Badge>
                ) : (
                  <Text variant="label" muted className="mt-0.5">
                    Completá tus datos para que te encuentren
                  </Text>
                )}
              </View>
            </View>
            {/* Dos botones del mismo peso obligan a elegir sin saber cuál es cuál. El que
                se usa a diario es editar; ver el perfil público es una consulta ocasional. */}
            <View className="flex-row items-center gap-2">
              <Button
                size="sm"
                className="flex-1"
                onPress={() => router.push("/(professional)/profile" as never)}
              >
                Editar mi perfil
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => router.push(`/pro/${profile.publicSlug}` as never)}
              >
                Ver público
              </Button>
            </View>
          </Card>
        </Section>

        {/* Accesos a lo que no entra en las tabs. */}
        <Section title="Más">
          <View className="flex-row flex-wrap gap-2.5">
            <Shortcut
              icon={Star}
              label="Reseñas"
              onPress={() => router.push("/(professional)/reviews" as never)}
            />
            <Shortcut
              icon={Gift}
              label="Premios"
              onPress={() => router.push("/(professional)/rewards" as never)}
            />
            <Shortcut
              icon={BadgePercent}
              label="Promociones"
              onPress={() => router.push("/(professional)/promotions" as never)}
            />
            <Shortcut
              icon={ChartNoAxesColumn}
              label="Analíticas"
              onPress={() => router.push("/(professional)/analytics" as never)}
            />
            <Shortcut
              icon={FileCheck2}
              label="Documentos"
              onPress={() => router.push("/(professional)/documents" as never)}
            />
          </View>
        </Section>
      </ScreenScroll>
    </Screen>
  );
}

type IconType = React.ComponentType<{ size?: number; color?: string }>;

/**
 * Métrica del resumen.
 *
 * El número manda: va grande y sin competencia visual. El ícono baja a 14px y se apoya al
 * lado de la etiqueta, no arriba en grande — cuando el ícono pesa igual que el dato, la
 * tarjeta se lee como una decoración y no como una cifra.
 */
function Tile({ icon: Icon, value, label }: { icon: IconType; value: string; label: string }) {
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

function Shortcut({
  icon: Icon,
  label,
  onPress,
}: {
  icon: IconType;
  label: string;
  onPress: () => void;
}) {
  return (
    <PressableCard onPress={onPress} className="min-w-[30%] flex-1 items-center gap-1.5 p-3.5">
      <Icon size={20} color={colors.primary} />
      <Text variant="label" numberOfLines={1} className="font-medium">
        {label}
      </Text>
    </PressableCard>
  );
}
