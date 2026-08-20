import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { OnboardProfessional } from "@/components/professional/onboard-professional";
import { ReplyReviewSheet } from "@/components/professional/reply-review-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenLoader, ScreenScroll } from "@/components/shared/screen";
import { RatingStars } from "@/components/shared/star-rating";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { professionalsApi } from "@/lib/api/professionals";
import { reviewsApi } from "@/lib/api/reviews";
import { formatDate } from "@/lib/format";

export default function ProfessionalReviews() {
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ["professional", "me"],
    queryFn: () => professionalsApi.myProfile(),
    retry: false,
  });
  const slug = profileQuery.data?.publicSlug;

  const reviewsQuery = useQuery({
    queryKey: ["public-reviews", slug],
    queryFn: () => reviewsApi.forProfessional(slug as string, { limit: 50 }),
    enabled: !!slug,
  });

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <ScreenLoader />
      </Screen>
    );
  }
  if (profileQuery.isError || !profileQuery.data) return <OnboardProfessional />;

  const summary = reviewsQuery.data?.summary;
  const items = reviewsQuery.data?.items ?? [];

  return (
    <Screen>
      <ScreenHeader
        title="Reseñas"
        description={
          summary
            ? `${Number(summary.averageRating).toFixed(1)} de promedio · ${summary.totalReviews} reseñas`
            : undefined
        }
        back
      />

      <ScreenScroll
        refreshing={reviewsQuery.isFetching && !reviewsQuery.isLoading}
        onRefresh={() => void reviewsQuery.refetch()}
      >
        {reviewsQuery.isLoading ? (
          <CardListSkeleton rows={4} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Todavía no tenés reseñas"
            description="Después de cada turno completado, el cliente puede calificarte."
          />
        ) : (
          items.map((r) => (
            <Card key={r.id} className="gap-2 p-4">
              <View className="flex-row items-center justify-between gap-2">
                <Text variant="body" className="font-semibold">
                  {r.clientFirstName}
                </Text>
                <Text variant="label" muted>
                  {formatDate(r.createdAt)}
                </Text>
              </View>

              <RatingStars rating={r.rating} size={14} />

              {r.comment ? (
                <Text variant="body" muted>
                  {r.comment}
                </Text>
              ) : null}

              {r.reply ? (
                <View className="rounded-xl bg-muted px-3 py-2.5">
                  <Text variant="caption">Tu respuesta</Text>
                  <Text variant="label" className="mt-0.5">
                    {r.reply}
                  </Text>
                </View>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onPress={() => setReplyTo(r.id)}
                >
                  Responder
                </Button>
              )}
            </Card>
          ))
        )}
      </ScreenScroll>

      {replyTo && slug ? (
        <ReplyReviewSheet open onClose={() => setReplyTo(null)} reviewId={replyTo} mySlug={slug} />
      ) : null}
    </Screen>
  );
}
