"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock, Heart, Star } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookAppointmentDialog } from "@/components/client/book-appointment-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { BackButton } from "@/components/shared/back-button";
import { Flexi } from "@/components/brand/flexi";
import { PageSpinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { reviewsApi } from "@/lib/api/reviews";
import { formatDate, formatMoney, initials } from "@/lib/format";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

export default function PublicProfessionalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { isAuthenticated, hasApprovedRole } = useAuth();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["public-professional", slug],
    queryFn: () => professionalsApi.publicProfile(slug),
  });

  const reviewsQuery = useQuery({
    queryKey: ["public-reviews", slug],
    queryFn: () => reviewsApi.forProfessional(slug, { limit: 20 }),
  });

  const favoritesQuery = useQuery({
    queryKey: ["favorites"],
    queryFn: () => reviewsApi.favorites(),
    enabled: isAuthenticated && hasApprovedRole("CLIENT"),
  });

  const isFavorite = favoritesQuery.data?.some((f) => f.slug === slug) ?? false;

  const favoriteMutation = useMutation({
    mutationFn: async (): Promise<{ professionalId: string; favorited: boolean }> =>
      isFavorite ? reviewsApi.removeFavorite(slug) : reviewsApi.addFavorite(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
      toast.success(isFavorite ? "Quitado de favoritos" : "Agregado a favoritos");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (profileQuery.isLoading) return <PageSpinner />;
  if (profileQuery.isError || !profileQuery.data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24">
        <EmptyState title="No encontramos este profesional" description="Revisá el link e intentá de nuevo." />
      </div>
    );
  }

  const pro = profileQuery.data;
  const [proFirstName, proLastName] = pro.displayName.split(" ");
  const rating = Number(pro.averageRating);
  const summary = reviewsQuery.data?.summary;

  return (
    <div className="min-h-screen bg-background pb-28 lg:pb-0">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          {/* Visible en TODOS los tamaños: esta página no tiene sidebar ni nav inferior,
              así que sin este botón en desktop la única salida era el back del navegador. */}
          <BackButton fallbackHref="/client/explore" />
          <Link href="/" className="hidden items-center gap-2 sm:flex" aria-label="FlexWi — inicio">
            <Flexi className="h-7 w-auto text-primary" />
            <span className="text-[17px] font-bold tracking-[-0.03em]">FlexWi</span>
          </Link>
          <div className="flex-1" />
          {isAuthenticated && hasApprovedRole("CLIENT") ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={isFavorite ? "Quitar de favoritos" : "Agregar a favoritos"}
              onClick={() => favoriteMutation.mutate()}
              disabled={favoriteMutation.isPending}
            >
              <Heart className={cn("size-5", isFavorite && "fill-destructive text-destructive")} />
            </Button>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">
        {/* Encabezado del perfil */}
        <section className="flex items-start gap-4">
          <span className="size-20 shrink-0 overflow-hidden rounded-3xl bg-accent">
            {pro.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pro.avatarUrl} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-2xl font-semibold text-accent-foreground">
                {initials(proFirstName, proLastName)}
              </span>
            )}
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <h1 className="t-title flex items-center gap-1.5">
              <span className="min-w-0 truncate">{pro.displayName}</span>
              {pro.isVerified ? <BadgeCheck className="size-5 shrink-0 text-primary" /> : null}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {rating > 0 ? (
                <span className="flex items-center gap-1 font-semibold">
                  <Star className="size-4 fill-foreground text-foreground" />
                  <span className="t-num">{rating.toFixed(1)}</span>
                  <span className="t-num font-normal text-muted-foreground">
                    · {pro.totalReviews} reseñas
                  </span>
                </span>
              ) : (
                <Badge variant="secondary">Todavía sin reseñas</Badge>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {pro.categories.map((c) => (
                <Badge key={c.id} variant="outline" className="rounded-full">
                  {c.name}
                </Badge>
              ))}
            </div>
          </div>
        </section>

        {pro.bio ? <p className="t-body mt-5 text-muted-foreground">{pro.bio}</p> : null}

        {/* Galería de trabajos: la prueba social del rubro. Va antes que los servicios
            porque el cliente decide mirando resultados, no leyendo una lista de precios. */}
        {pro.portfolio.length > 0 ? (
          <section className="mt-7">
            <h2 className="t-caption text-muted-foreground">Sus trabajos</h2>
            <div className="no-scrollbar -mx-4 mt-2.5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4">
              {pro.portfolio.map((photo) => (
                <figure
                  key={photo.id}
                  className="w-[68%] shrink-0 snap-start overflow-hidden rounded-2xl border border-border bg-muted sm:w-[42%]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={photo.caption ?? ""}
                    loading="lazy"
                    className="aspect-[4/5] w-full object-cover"
                  />
                </figure>
              ))}
            </div>
          </section>
        ) : null}

        {/* Servicios */}
        <section className="mt-8">
          <h2 className="text-lg font-semibold">Servicios</h2>
          {pro.services.length === 0 ? (
            <EmptyState title="Todavía no cargó servicios" className="mt-3 border-none py-8" />
          ) : (
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border">
              {pro.services.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-4 bg-card px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium">
                      <span className="truncate">{s.name}</span>
                      {s.isPopular ? (
                        <Badge className="shrink-0 rounded-full text-[10px]">Popular</Badge>
                      ) : null}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[13px] text-muted-foreground">
                      <Clock className="size-3.5" /> {s.durationMin} min
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold">{formatMoney(s.price)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Reseñas */}
        <section className="mt-8">
          <h2 className="flex items-baseline gap-2 text-lg font-semibold">
            Reseñas
            {summary && summary.totalReviews > 0 ? (
              <span className="text-sm font-normal text-muted-foreground">
                {Number(summary.averageRating).toFixed(1)} · {summary.totalReviews}
              </span>
            ) : null}
          </h2>
          {!reviewsQuery.data || reviewsQuery.data.items.length === 0 ? (
            <EmptyState title="Todavía no tiene reseñas" className="mt-3 border-none py-8" />
          ) : (
            <div className="mt-3 space-y-3">
              {reviewsQuery.data.items.map((r) => (
                <article key={r.id} className="rounded-2xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Avatar className="size-9">
                        <AvatarFallback className="bg-muted text-xs font-semibold">
                          {initials(r.clientFirstName)}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="text-sm font-medium leading-tight">{r.clientFirstName}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</p>
                      </div>
                    </div>
                    <span className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={cn(
                            "size-3.5",
                            i < r.rating ? "fill-foreground text-foreground" : "fill-none text-muted-foreground/30",
                          )}
                        />
                      ))}
                    </span>
                  </div>
                  {r.comment ? <p className="mt-2.5 text-sm leading-relaxed">{r.comment}</p> : null}
                  {r.reply ? (
                    <div className="mt-3 rounded-xl bg-muted/60 px-3 py-2.5 text-[13px]">
                      <span className="font-medium">Respuesta de {proFirstName}: </span>
                      {r.reply}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Barra de reserva fija: el CTA nunca se pierde al hacer scroll (patrón Airbnb/Booking). */}
      {pro.services.length > 0 ? (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold leading-tight">
                {formatMoney(Math.min(...pro.services.map((s) => Number(s.price))))}
              </p>
              <p className="text-xs text-muted-foreground">precio desde</p>
            </div>
            <BookAppointmentDialog professionalId={pro.id} professionalSlug={slug} services={pro.services} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
