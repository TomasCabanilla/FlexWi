import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, Coins, Gift, Percent, Sparkles, Ticket, Trophy } from "lucide-react-native";
import { View } from "react-native";
import { EmptyState, ErrorState } from "@/components/shared/empty-state";
import { Screen, ScreenScroll, Section } from "@/components/shared/screen";
import { tierLabels } from "@/components/shared/status-badge";
import { TopBar } from "@/components/shared/top-bar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { gamificationApi } from "@/lib/api/gamification";
import { formatNumber } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { ClientLevel, Reward } from "@/lib/api/types";

type IconType = React.ComponentType<{ size?: number; color?: string }>;

/** Escalera de niveles: ver dónde estás y qué sigue es la mitad de por qué un programa de puntos funciona. */
const LEVELS: ClientLevel[] = ["BRONZE", "SILVER", "GOLD", "PLATINUM"];

/** Los tres pasos del programa. Sin esto el saldo es un número sin origen. */
const HOW_TO_EARN: { icon: IconType; title: string; body: string }[] = [
  {
    icon: CalendarCheck,
    title: "Reservás y asistís",
    body: "Cada turno completado te suma puntos automáticamente.",
  },
  {
    icon: Trophy,
    title: "Subís de nivel",
    body: "Más turnos en el año, mejor nivel y más beneficios.",
  },
  {
    icon: Gift,
    title: "Canjeás premios",
    body: "Usá tus puntos en descuentos y servicios gratis.",
  },
];

/** El ícono dice de qué tipo es el premio antes de leer el nombre. */
function rewardIcon(type: Reward["rewardType"]): IconType {
  if (type === "DISCOUNT_PCT") return Percent;
  if (type === "DISCOUNT_FIXED") return Ticket;
  return Gift;
}

/** Qué da el premio, en una línea: el nombre solo puede ser cualquier cosa ("Premio 3"). */
function rewardValue(r: Reward): string | null {
  if (r.rewardType === "DISCOUNT_PCT" && r.discountPct) {
    return `${Number(r.discountPct)}% de descuento`;
  }
  if (r.rewardType === "DISCOUNT_FIXED" && r.value) {
    return `$${formatNumber(Number(r.value))} de descuento`;
  }
  if (r.rewardType === "FREE_SERVICE") return "Servicio gratis";
  return null;
}

export default function RewardsScreen() {
  const summary = useQuery({
    queryKey: ["gamification", "me"],
    queryFn: () => gamificationApi.me(),
  });
  const rewards = useQuery({
    queryKey: ["gamification", "rewards"],
    queryFn: () => gamificationApi.rewards(),
  });

  const data = summary.data;
  // Progreso al siguiente nivel: si no hay siguiente, la barra queda llena.
  const progress =
    data && data.nextLevelAt
      ? Math.min(1, Math.max(0, (data.completedLast12mo ?? 0) / data.nextLevelAt))
      : 1;

  const balance = data?.pointsBalance ?? 0;
  const all = (rewards.data ?? []).slice().sort((a, b) => a.pointsCost - b.pointsCost);
  // Separar lo alcanzable de lo que falta convierte una lista plana en una meta.
  const ready = all.filter((r) => balance >= r.pointsCost);
  const locked = all.filter((r) => balance < r.pointsCost);

  return (
    <Screen>
      <TopBar basePath="/(client)" />

      <ScreenScroll
        refreshing={summary.isFetching && !summary.isLoading}
        onRefresh={() => {
          void summary.refetch();
          void rewards.refetch();
        }}
        contentClassName="gap-6 pt-1"
      >
        <View>
          <Text variant="display">Puntos y premios</Text>
          <Text variant="body" muted className="mt-1">
            Sumás con cada turno. Los canjeás cuando quieras.
          </Text>
        </View>

        {summary.isLoading ? (
          <HeroSkeleton />
        ) : summary.isError ? (
          <ErrorState
            message="No pudimos cargar tus puntos."
            onRetry={() => void summary.refetch()}
          />
        ) : data ? (
          <>
            {/* Panel de saldo en primario sólido: es el dato por el que se entra a esta
                pantalla, y sobre tarjeta blanca competía de igual a igual con la lista. */}
            <Card className="gap-4 border-primary bg-primary p-5">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <Coins size={15} color={colors.primaryForeground} />
                    <Text variant="caption" className="text-primary-foreground" numberOfLines={1}>
                      TU SALDO
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    className="mt-1.5 text-[40px] font-bold leading-none tracking-tighter tabular-nums text-primary-foreground"
                  >
                    {formatNumber(balance)}
                  </Text>
                  <Text variant="label" className="mt-1 text-primary-foreground">
                    puntos disponibles
                  </Text>
                </View>

                <View className="size-12 items-center justify-center rounded-2xl bg-primary-foreground/20">
                  <Sparkles size={24} color={colors.primaryForeground} />
                </View>
              </View>

              {/* Escalera: el nivel actual en sólido, los ya superados tenues, los que faltan apagados. */}
              <View className="flex-row gap-1.5">
                {LEVELS.map((lvl) => {
                  const current = lvl === data.level;
                  const reached = LEVELS.indexOf(lvl) < LEVELS.indexOf(data.level);
                  return (
                    <View
                      key={lvl}
                      className={
                        current
                          ? "flex-1 items-center rounded-full bg-primary-foreground py-1.5"
                          : reached
                            ? "flex-1 items-center rounded-full bg-primary-foreground/30 py-1.5"
                            : "flex-1 items-center rounded-full bg-primary-foreground/10 py-1.5"
                      }
                    >
                      <Text
                        numberOfLines={1}
                        className={
                          current
                            ? "text-[12px] font-bold text-primary"
                            : "text-[12px] font-semibold text-primary-foreground"
                        }
                      >
                        {tierLabels[lvl]}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <View className="gap-1.5">
                <Progress
                  value={progress}
                  className="bg-primary-foreground/25"
                  barClassName="bg-primary-foreground"
                />
                <Text variant="label" className="text-primary-foreground">
                  {data.nextLevelAt
                    ? `${data.completedLast12mo} de ${data.nextLevelAt} turnos · te faltan ${data.toNextLevel} para el próximo nivel`
                    : "Llegaste al nivel máximo"}
                </Text>
              </View>
            </Card>

            <Section
              title="Podés canjear ahora"
              action={
                ready.length > 0 ? (
                  <Badge tone="success">
                    {`${ready.length} disponible${ready.length === 1 ? "" : "s"}`}
                  </Badge>
                ) : null
              }
            >
              {rewards.isLoading ? (
                <RewardsSkeleton />
              ) : all.length === 0 ? (
                <EmptyState
                  icon={Gift}
                  title="Todavía no hay premios cargados"
                  description="Cuando haya premios disponibles los vas a ver acá."
                />
              ) : ready.length === 0 ? (
                <EmptyState
                  icon={Gift}
                  title="Todavía no te alcanza"
                  description={`Te faltan ${formatNumber(all[0]!.pointsCost - balance)} puntos para tu primer premio.`}
                />
              ) : (
                <View className="gap-2.5">
                  {ready.map((r) => (
                    <RewardRow key={r.id} reward={r} balance={balance} />
                  ))}
                </View>
              )}
            </Section>

            {locked.length > 0 ? (
              <Section title="Seguí sumando">
                <View className="gap-2.5">
                  {locked.map((r) => (
                    <RewardRow key={r.id} reward={r} balance={balance} />
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        ) : null}

        <Section title="Cómo sumás puntos">
          <Card className="gap-3 p-4">
            {HOW_TO_EARN.map((step) => {
              const Icon = step.icon;
              return (
                <View key={step.title} className="flex-row items-start gap-3">
                  <View className="size-9 items-center justify-center rounded-xl bg-accent">
                    <Icon size={17} color={colors.accentForeground} />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text variant="label" className="font-semibold">
                      {step.title}
                    </Text>
                    <Text variant="label" muted>
                      {step.body}
                    </Text>
                  </View>
                </View>
              );
            })}
          </Card>
        </Section>
      </ScreenScroll>
    </Screen>
  );
}

/**
 * Fila de premio.
 *
 * Cuando no alcanza, la barra muestra cuánto falta en vez de sólo decir que no: un premio
 * inalcanzable sin progreso visible se lee como una lista de cosas que no podés tener.
 */
function RewardRow({ reward, balance }: { reward: Reward; balance: number }) {
  const Icon = rewardIcon(reward.rewardType);
  const affordable = balance >= reward.pointsCost;
  const detail = rewardValue(reward);

  return (
    <Card className="gap-2.5 p-4">
      <View className="flex-row items-center gap-3">
        <View
          className={
            affordable
              ? "size-11 items-center justify-center rounded-2xl bg-accent"
              : "size-11 items-center justify-center rounded-2xl bg-muted"
          }
        >
          <Icon size={20} color={affordable ? colors.accentForeground : colors.mutedForeground} />
        </View>

        <View className="min-w-0 flex-1">
          <Text variant="heading" numberOfLines={1}>
            {reward.name}
          </Text>
          <Text variant="label" muted numberOfLines={1}>
            {detail ? `${detail} · ` : ""}
            {formatNumber(reward.pointsCost)} puntos
          </Text>
        </View>

        {affordable ? <Badge tone="success">Listo</Badge> : null}
      </View>

      {!affordable ? (
        <View className="gap-1.5">
          <Progress value={balance / reward.pointsCost} />
          <Text variant="label" muted>
            Te faltan {formatNumber(reward.pointsCost - balance)} puntos
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

/** Mismo alto y forma que el panel real: la pantalla no salta cuando llegan los datos. */
function HeroSkeleton() {
  return (
    <View className="gap-4 rounded-2xl border border-border bg-card p-5">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-3 w-24" />
        </View>
        <Skeleton className="size-12 rounded-2xl" />
      </View>
      <Skeleton className="h-7 w-full rounded-full" />
      <Skeleton className="h-2 w-full rounded-full" />
    </View>
  );
}

function RewardsSkeleton() {
  return (
    <View className="gap-2.5">
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <Skeleton className="size-11 rounded-2xl" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </View>
        </View>
      ))}
    </View>
  );
}
