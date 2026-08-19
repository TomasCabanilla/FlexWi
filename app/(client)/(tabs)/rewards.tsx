import { useQuery } from "@tanstack/react-query";
import { Gift, Sparkles } from "lucide-react-native";
import { ActivityIndicator, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { gamificationApi } from "@/lib/api/gamification";
import { formatNumber } from "@/lib/format";
import { tierLabels } from "@/lib/status-meta";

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

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView
        contentContainerClassName="gap-5 px-4 pb-8 pt-2"
        refreshControl={
          <RefreshControl
            refreshing={summary.isFetching && !summary.isLoading}
            onRefresh={() => void summary.refetch()}
          />
        }
      >
        <Text variant="display">Puntos y premios</Text>

        {summary.isLoading ? (
          <ActivityIndicator color="#4749B7" />
        ) : data ? (
          <>
            <Card className="gap-3 p-5">
              <View className="flex-row items-center gap-3">
                <View className="size-12 items-center justify-center rounded-2xl bg-primary">
                  <Sparkles size={22} color="#FFFFFF" />
                </View>
                <View className="flex-1">
                  <Text variant="display" className="text-primary">
                    {formatNumber(data.pointsBalance)}
                  </Text>
                  <Text variant="label" muted>
                    puntos · nivel {tierLabels[data.level]}
                  </Text>
                </View>
              </View>

              <View className="gap-1.5">
                <View className="h-2 overflow-hidden rounded-full bg-muted">
                  <View
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </View>
                <Text variant="label" muted>
                  {data.nextLevelAt
                    ? `Te faltan ${data.toNextLevel} turnos para el próximo nivel`
                    : "Llegaste al nivel máximo"}
                </Text>
              </View>
            </Card>

            <View className="gap-2">
              <Text variant="caption">Premios disponibles</Text>
              {(rewards.data ?? []).length === 0 ? (
                <Card className="items-center gap-2 p-6">
                  <Gift size={32} color="#6B6975" />
                  <Text variant="body" muted className="text-center">
                    Todavía no hay premios cargados.
                  </Text>
                </Card>
              ) : (
                (rewards.data ?? []).map((r) => (
                  <Card key={r.id} className="flex-row items-center gap-3 p-4">
                    <View className="size-10 items-center justify-center rounded-xl bg-accent">
                      <Gift size={18} color="#3A3894" />
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text variant="heading" numberOfLines={1}>
                        {r.name}
                      </Text>
                      <Text variant="label" muted>
                        {formatNumber(r.pointsCost)} puntos
                      </Text>
                    </View>
                    {data.pointsBalance >= r.pointsCost ? (
                      <Text variant="label" className="font-semibold text-success">
                        Podés canjearlo
                      </Text>
                    ) : (
                      <Text variant="label" muted>
                        Te faltan {formatNumber(r.pointsCost - data.pointsBalance)}
                      </Text>
                    )}
                  </Card>
                ))
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
