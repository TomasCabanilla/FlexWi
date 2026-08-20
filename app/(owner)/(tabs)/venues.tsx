import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Building2, ChevronRight, MapPin, Plus } from "lucide-react-native";
import { FlatList, RefreshControl, View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { StatusBadge, venueMeta } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { PressableCard } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { venuesApi } from "@/lib/api/venues";
import { colors } from "@/lib/theme";

export default function OwnerVenues() {
  const router = useRouter();
  const query = useQuery({ queryKey: ["venues", "mine"], queryFn: () => venuesApi.listMine() });

  return (
    <Screen>
      <ScreenHeader
        title="Mis locales"
        description="Los espacios que publicás para que los profesionales alquilen."
        right={
          <Button size="sm" onPress={() => router.push("/(owner)/venue/new" as never)}>
            <Plus size={15} color={colors.primaryForeground} />
            <Text variant="label" className="font-semibold text-primary-foreground">
              Nuevo
            </Text>
          </Button>
        }
      />

      {query.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={3} />
        </View>
      ) : (
        <FlatList
          data={query.data ?? []}
          keyExtractor={(v) => v.id}
          contentContainerClassName="gap-2.5 px-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={query.isFetching && !query.isLoading}
              onRefresh={() => void query.refetch()}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item: v }) => (
            <PressableCard
              onPress={() => router.push(`/(owner)/venue/${v.id}` as never)}
              className="flex-row items-center gap-3 p-3.5"
            >
              <View className="size-11 items-center justify-center rounded-xl bg-accent">
                <Building2 size={19} color={colors.accentForeground} />
              </View>
              <View className="min-w-0 flex-1">
                <View className="flex-row items-center gap-2">
                  <Text variant="body" numberOfLines={1} className="shrink font-semibold">
                    {v.name}
                  </Text>
                  <StatusBadge map={venueMeta} value={v.status} />
                </View>
                <View className="mt-0.5 flex-row items-center gap-1">
                  <MapPin size={12} color={colors.mutedForeground} />
                  <Text variant="label" muted numberOfLines={1} className="flex-1">
                    {v.address}, {v.city}
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </PressableCard>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={Building2}
              title="Todavía no publicaste ningún local"
              description="Cargalo una sola vez con sus espacios, fotos y horarios. Toma un par de minutos."
              action={
                <Button onPress={() => router.push("/(owner)/venue/new" as never)}>
                  <Plus size={16} color={colors.primaryForeground} />
                  <Text variant="label" className="font-semibold text-primary-foreground">
                    Publicar mi local
                  </Text>
                </Button>
              }
            />
          }
        />
      )}
    </Screen>
  );
}
