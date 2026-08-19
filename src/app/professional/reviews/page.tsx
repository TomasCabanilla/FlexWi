"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { OnboardProfessional } from "@/components/professional/onboard-professional";
import { ReplyReviewDialog } from "@/components/professional/reply-review-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton, PageSpinner } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { RatingStars } from "@/components/shared/rating-stars";
import { professionalsApi } from "@/lib/api/professionals";
import { reviewsApi } from "@/lib/api/reviews";
import { formatDate } from "@/lib/format";

export default function ProfessionalReviewsPage() {
  const profileQuery = useQuery({ queryKey: ["professional", "me"], queryFn: () => professionalsApi.myProfile(), retry: false });
  const slug = profileQuery.data?.publicSlug;

  const reviewsQuery = useQuery({
    queryKey: ["public-reviews", slug],
    queryFn: () => reviewsApi.forProfessional(slug as string, { limit: 50 }),
    enabled: !!slug,
  });

  if (profileQuery.isLoading) return <PageSpinner />;
  if (profileQuery.isError) return <OnboardProfessional />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reseñas"
        description={
          reviewsQuery.data
            ? `${Number(reviewsQuery.data.summary.averageRating).toFixed(1)} de promedio · ${reviewsQuery.data.summary.totalReviews} reseñas`
            : undefined
        }
      />
      {reviewsQuery.isLoading ? (
        <ListSkeleton count={4} />
      ) : !reviewsQuery.data || reviewsQuery.data.items.length === 0 ? (
        <EmptyState  title="Todavía no tenés reseñas" />
      ) : (
        <div className="space-y-3">
          {reviewsQuery.data.items.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-2 py-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">{r.clientFirstName}</p>
                  <span className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</span>
                </div>
                <RatingStars rating={r.rating} />
                {r.comment ? <p className="text-sm text-muted-foreground">{r.comment}</p> : null}
                {r.reply ? (
                  <div className="rounded-md bg-muted/60 px-3 py-2 text-xs">
                    <span className="font-medium">Tu respuesta: </span>
                    {r.reply}
                  </div>
                ) : (
                  <ReplyReviewDialog reviewId={r.id} mySlug={slug as string} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
