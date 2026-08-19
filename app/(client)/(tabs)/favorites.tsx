import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { BadgeCheck, ChevronRight, Heart, Star } from "lucide-react-native";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PressableCard } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { reviewsApi } from "@/lib/api/reviews";
import { initials } from "@/lib/format";

export default function FavoritesScreen() {
  const router = useRouter();
  const query = useQuery({ queryKey: ["favorites"], queryFn: () => reviewsApi.favorites() });

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <View className="gap-1 px-4 pb-2 pt-2">
        <Text variant="display">Favoritos</Text>
        <Text variant="body" muted>
          Tus profesionales de confianza, a un toque.
        </Text>
      </View>

      {query.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#4749B7" />
        </View>
      ) : (
        <FlatList
          data={query.data ?? []}
          keyExtractor={(f) => f.slug}
          contentContainerClassName="gap-2.5 px-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={query.isFetching && !query.isLoading}
              onRefresh={() => void query.refetch()}
            />
          }
          renderItem={({ item }) => {
            const [first, last] = item.displayName.split(" ");
            const rating = Number(item.averageRating);
            return (
              <PressableCard
                onPress={() => router.push(`/pro/${item.slug}`)}
                className="flex-row items-center gap-3 p-3.5"
              >
                <View className="size-12 items-center justify-center rounded-full bg-accent">
                  <Text variant="label" className="font-semibold text-accent-foreground">
                    {initials(first, last)}
                  </Text>
                </View>

                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1">
                    <Text variant="heading" numberOfLines={1} className="flex-1">
                      {item.displayName}
                    </Text>
                    {item.isVerified ? <BadgeCheck size={15} color="#4749B7" /> : null}
                  </View>
                  {rating > 0 ? (
                    <View className="mt-0.5 flex-row items-center gap-1">
                      <Star size={12} color="#131319" fill="#131319" />
                      <Text variant="label" className="font-semibold">
                        {rating.toFixed(1)}
                      </Text>
                      <Text variant="label" muted>
                        · {item.totalReviews} reseñas
                      </Text>
                    </View>
                  ) : (
                    <Text variant="label" muted>
                      Todavía sin reseñas
                    </Text>
                  )}
                </View>

                <ChevronRight size={18} color="#6B6975" />
              </PressableCard>
            );
          }}
          ListEmptyComponent={
            <View className="items-center gap-2 py-16">
              <Heart size={40} color="#6B6975" />
              <Text variant="heading">Todavía no tenés favoritos</Text>
              <Text variant="body" muted className="text-center">
                Marcá a tu profesional de confianza desde su perfil.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}
