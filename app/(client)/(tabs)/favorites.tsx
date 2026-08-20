import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { BadgeCheck, ChevronRight, Compass, Heart } from "lucide-react-native";
import { FlatList, View } from "react-native";
import { RefreshControl } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen } from "@/components/shared/screen";
import { RatingStars } from "@/components/shared/star-rating";
import { TopBar } from "@/components/shared/top-bar";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PressableCard } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { reviewsApi } from "@/lib/api/reviews";
import { colors } from "@/lib/theme";

export default function FavoritesScreen() {
  const router = useRouter();
  const query = useQuery({ queryKey: ["favorites"], queryFn: () => reviewsApi.favorites() });

  return (
    <Screen>
      <TopBar basePath="/(client)" />

      <View className="gap-1 px-4 pb-3 pt-1">
        <Text variant="display">Favoritos</Text>
        <Text variant="body" muted>
          Tus profesionales de confianza, a un toque.
        </Text>
      </View>

      {query.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={4} />
        </View>
      ) : (
        <FlatList
          data={query.data ?? []}
          keyExtractor={(f) => f.slug}
          contentContainerClassName="gap-2.5 px-4 pb-10"
          refreshControl={
            <RefreshControl
              refreshing={query.isFetching && !query.isLoading}
              onRefresh={() => void query.refetch()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          renderItem={({ item }) => {
            const [first, last] = item.displayName.split(" ");
            return (
              <PressableCard
                onPress={() => router.push(`/pro/${item.slug}`)}
                accessibilityLabel={`Ver el perfil de ${item.displayName}`}
                className="flex-row items-center gap-3 p-3.5"
              >
                <Avatar firstName={first} lastName={last} size={48} />

                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1">
                    <Text variant="heading" numberOfLines={1} className="flex-1">
                      {item.displayName}
                    </Text>
                    {item.isVerified ? <BadgeCheck size={15} color={colors.primary} /> : null}
                  </View>
                  {/* `RatingStars` ya resuelve el caso "todavía sin reseñas" con su propio texto. */}
                  <View className="mt-0.5">
                    <RatingStars rating={item.averageRating} count={item.totalReviews} />
                  </View>
                </View>

                <ChevronRight size={18} color={colors.mutedForeground} />
              </PressableCard>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon={Heart}
              title="Todavía no tenés favoritos"
              description="Marcá a tu profesional de confianza desde su perfil y lo vas a tener siempre a mano."
              action={
                <Button variant="outline" onPress={() => router.push("/(client)/explore" as never)}>
                  <Compass size={16} color={colors.foreground} />
                  <Text variant="label" className="font-semibold">
                    Explorar profesionales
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
