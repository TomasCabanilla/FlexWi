import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, BadgeCheck, Clock, Heart, Star } from "lucide-react-native";
import { FlatList, Pressable, View } from "react-native";
import { BookAppointmentButton } from "@/components/client/book-appointment-sheet";
import { StationRow } from "@/components/client/station-row";
import { EmptyState } from "@/components/shared/empty-state";
import { RatingStars } from "@/components/shared/star-rating";
import { Screen, ScreenLoader, ScreenScroll, Section } from "@/components/shared/screen";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { professionalsApi } from "@/lib/api/professionals";
import { reviewsApi } from "@/lib/api/reviews";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney } from "@/lib/format";
import { colors, floatShadow } from "@/lib/theme";
import { cn } from "@/lib/utils";

export default function PublicProfileScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();

  const profileQuery = useQuery({
    queryKey: ["pro", slug],
    queryFn: () => professionalsApi.publicProfile(slug as string),
    enabled: !!slug,
  });
  const reviewsQuery = useQuery({
    queryKey: ["pro", slug, "reviews"],
    queryFn: () => reviewsApi.forProfessional(slug as string, {}),
    enabled: !!slug,
  });
  const favoritesQuery = useQuery({
    queryKey: ["favorites"],
    queryFn: () => reviewsApi.favorites(),
    enabled: isAuthenticated,
  });

  const isFavorite = (favoritesQuery.data ?? []).some((f) => f.slug === slug);

  const toggleFavorite = useMutation({
    // Se envuelve en async/void porque alta y baja devuelven `favorited: true|false`, dos
    // tipos distintos que no unifican en la firma de `mutationFn`.
    mutationFn: async () => {
      if (isFavorite) await reviewsApi.removeFavorite(slug as string);
      else await reviewsApi.addFavorite(slug as string);
    },
    onSuccess: () => {
      toast.success(isFavorite ? "Lo sacamos de favoritos" : "Guardado en favoritos");
      void queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
    onError: () => toast.error("No pudimos actualizar tus favoritos."),
  });

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <ScreenLoader />
      </Screen>
    );
  }

  const pro = profileQuery.data;
  if (!pro) {
    return (
      <Screen>
        <View className="flex-1 justify-center px-4">
          <EmptyState
            mood="busca"
            title="No encontramos este profesional"
            description="Puede que haya dado de baja su perfil público."
          />
        </View>
      </Screen>
    );
  }

  const [first, last] = pro.displayName.split(" ");
  const reviews = reviewsQuery.data?.items ?? [];

  return (
    <Screen>
      {/* Volver y favorito siempre visibles: esta pantalla no tiene tabs abajo. */}
      <View className="flex-row items-center justify-between px-2 py-1">
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(client)" as never)
          }
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          className="size-11 items-center justify-center rounded-full"
        >
          <ArrowLeft size={22} color={colors.foreground} />
        </Pressable>

        {isAuthenticated ? (
          <Pressable
            onPress={() => toggleFavorite.mutate()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? "Sacar de favoritos" : "Guardar en favoritos"}
            className="size-11 items-center justify-center rounded-full"
          >
            <Heart
              size={22}
              color={isFavorite ? colors.destructive : colors.foreground}
              fill={isFavorite ? colors.destructive : "transparent"}
            />
          </Pressable>
        ) : null}
      </View>

      <ScreenScroll>
        <View className="flex-row items-start gap-4">
          <Avatar url={pro.avatarUrl} firstName={first} lastName={last} size={80} rounded="xl" />

          <View className="min-w-0 flex-1 gap-1.5">
            <View className="flex-row items-center gap-1.5">
              <Text variant="title" numberOfLines={1} className="flex-1">
                {pro.displayName}
              </Text>
              {pro.isVerified ? <BadgeCheck size={20} color={colors.primary} /> : null}
            </View>

            {Number(pro.averageRating) > 0 ? (
              <RatingStars rating={pro.averageRating} size={15} count={pro.totalReviews} />
            ) : (
              <Badge tone="neutral">Todavía sin reseñas</Badge>
            )}

            <View className="flex-row flex-wrap gap-1.5">
              {pro.categories.map((c) => (
                <Badge key={c.id} tone="info">
                  {c.name}
                </Badge>
              ))}
            </View>
          </View>
        </View>

        {pro.bio ? (
          <Text variant="body" muted>
            {pro.bio}
          </Text>
        ) : null}

        {/* Dónde atiende, antes que los precios: si la dirección no le sirve al cliente,
            el resto de la pantalla no importa. Sale de los locales que el profesional
            alquiló — hasta ahora ese dato moría entre él y el dueño del local. */}
        {pro.stations.length > 0 ? (
          <Section title="Dónde atiende">
            <Card className="gap-3 p-4">
              {pro.stations.slice(0, 4).map((s) => (
                <StationRow key={`${s.spaceId}-${s.startDatetime}`} station={s} />
              ))}
              <Text variant="label" muted>
                Al reservar, tu turno se confirma en uno de estos locales.
              </Text>
            </Card>
          </Section>
        ) : null}

        {/* Galería de trabajos: la prueba social del rubro, antes que la lista de precios. */}
        {pro.portfolio.length > 0 ? (
          <Section title="Sus trabajos">
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={pro.portfolio}
              keyExtractor={(p) => p.id}
              contentContainerClassName="gap-2.5 px-4"
              className="-mx-4 grow-0"
              renderItem={({ item }) => (
                <View className="h-64 w-52 overflow-hidden rounded-2xl border border-border bg-muted">
                  <Image
                    source={{ uri: item.url }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                    transition={200}
                  />
                </View>
              )}
            />
          </Section>
        ) : null}

        <Section title="Servicios">
          {pro.services.length === 0 ? (
            <Text variant="body" muted>
              Todavía no cargó servicios.
            </Text>
          ) : (
            <Card className="overflow-hidden">
              {pro.services.map((s, i) => (
                <View
                  key={s.id}
                  className={cn(
                    "flex-row items-center justify-between gap-4 p-4",
                    i > 0 && "border-t border-border",
                  )}
                >
                  <View className="min-w-0 flex-1">
                    <Text variant="heading" numberOfLines={1}>
                      {s.name}
                    </Text>
                    <View className="mt-0.5 flex-row items-center gap-1">
                      <Clock size={12} color={colors.mutedForeground} />
                      <Text variant="label" muted>
                        {s.durationMin} min
                      </Text>
                    </View>
                  </View>
                  <Text variant="heading">{formatMoney(s.price)}</Text>
                </View>
              ))}
            </Card>
          )}
        </Section>

        {reviews.length > 0 ? (
          <Section title="Reseñas">
            {reviews.slice(0, 5).map((r) => (
              <Card key={r.id} className="gap-1.5 p-4">
                <View className="flex-row items-center gap-2">
                  <Text variant="label" className="font-semibold">
                    {r.clientFirstName}
                  </Text>
                  <View className="flex-row items-center gap-0.5">
                    <Star size={12} color={colors.foreground} fill={colors.foreground} />
                    <Text variant="label" className="font-semibold">
                      {r.rating}
                    </Text>
                  </View>
                </View>
                {r.comment ? (
                  <Text variant="body" muted>
                    {r.comment}
                  </Text>
                ) : null}
                {r.reply ? (
                  <View className="mt-1 rounded-xl bg-muted p-3">
                    <Text variant="caption">Respuesta del profesional</Text>
                    <Text variant="label" className="mt-0.5">
                      {r.reply}
                    </Text>
                  </View>
                ) : null}
              </Card>
            ))}
          </Section>
        ) : null}
      </ScreenScroll>

      {/* Barra de acción fija: reservar es lo único que importa en esta pantalla. */}
      <View className="border-t border-border bg-card px-4 pb-6 pt-3" style={floatShadow}>
        <BookAppointmentButton
          professionalId={pro.id}
          professionalSlug={pro.slug}
          services={pro.services}
        />
      </View>
    </Screen>
  );
}
