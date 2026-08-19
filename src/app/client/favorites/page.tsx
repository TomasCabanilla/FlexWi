"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HeartOff } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { RatingStars } from "@/components/shared/rating-stars";
import { LinkButton } from "@/components/shared/link-button";
import { apiErrorMessage } from "@/lib/api/client";
import { reviewsApi } from "@/lib/api/reviews";
import { formatDate, initials } from "@/lib/format";

export default function FavoritesPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["favorites"], queryFn: () => reviewsApi.favorites() });

  const removeMutation = useMutation({
    mutationFn: (slug: string) => reviewsApi.removeFavorite(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
      toast.success("Quitado de favoritos");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Favoritos" description="Tus profesionales de confianza, a un click." />
      {query.isLoading ? (
        <ListSkeleton count={4} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState
          
          title="Todavía no tenés favoritos"
          description="Marcá a tu profesional de confianza desde su perfil público."
          action={<LinkButton href="/client/explore">Buscar profesional</LinkButton>}
        />
      ) : (
        <div className="space-y-2">
          {query.data.map((f) => {
            const [firstName, lastName] = f.displayName.split(" ");
            return (
            <div key={f.slug} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
              <Link href={`/pro/${f.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar>
                  <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
                    {initials(firstName, lastName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{f.displayName}</p>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <RatingStars rating={Number(f.averageRating)} />
                    <span>
                      ({f.totalReviews}) · desde {formatDate(f.favoritedAt)}
                    </span>
                  </div>
                </div>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Quitar de favoritos"
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate(f.slug)}
              >
                <HeartOff className="size-4" />
              </Button>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
