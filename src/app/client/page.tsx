"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, CalendarClock, Gift, Heart, MapPin, Search, Star } from "lucide-react";
import Link from "next/link";
import { AppointmentRow } from "@/components/client/appointment-row";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkButton } from "@/components/shared/link-button";
import { ListSkeleton } from "@/components/shared/loading";
import { appointmentsApi } from "@/lib/api/appointments";
import { catalogApi } from "@/lib/api/catalog";
import { gamificationApi } from "@/lib/api/gamification";
import { professionalsApi } from "@/lib/api/professionals";
import { reviewsApi } from "@/lib/api/reviews";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney, formatNumber, initials } from "@/lib/format";
import { useGeolocation } from "@/lib/use-geolocation";
import { tierLabels } from "@/lib/status-meta";

const ACTIVE_STATUSES = ["REQUESTED", "LOCATION_PROPOSED", "RENEGOTIATING", "CONFIRMED", "IN_PROGRESS"];

export default function ClientHomePage() {
  const { user } = useAuth();
  const { status: geoStatus, coords } = useGeolocation();

  const apptsQuery = useQuery({ queryKey: ["appointments", "mine"], queryFn: () => appointmentsApi.mine() });
  const gamiQuery = useQuery({ queryKey: ["gamification", "me"], queryFn: () => gamificationApi.me() });
  const favoritesQuery = useQuery({ queryKey: ["favorites"], queryFn: () => reviewsApi.favorites() });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  const nearbyQuery = useQuery({
    queryKey: ["discover", "home", coords.lat, coords.lng],
    queryFn: () => professionalsApi.discover({ lat: coords.lat, lng: coords.lng, radiusKm: 25, limit: 4 }),
    enabled: geoStatus !== "locating",
  });

  const upcoming = (apptsQuery.data ?? []).filter((a) => ACTIVE_STATUSES.includes(a.status));
  const nextAppt = upcoming[upcoming.length - 1];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="t-display">Hola, {user?.firstName ?? ""} 👋</h1>
        <p className="t-body mt-1 text-muted-foreground">¿Con quién querés reservar hoy?</p>
      </header>

      {/* Buscador: la acción principal del cliente, arriba de todo */}
      <Link
        href="/client/explore"
        className="interactive flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-card"
      >
        <Search className="size-5 shrink-0 text-muted-foreground" />
        <span className="flex-1 text-[15px] text-muted-foreground">Buscar profesionales cerca tuyo</span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>

      {/* Rubros: entrada directa a lo que el cliente busca */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {(categoriesQuery.data ?? []).map((c) => (
          <Link
            key={c.id}
            href={`/client/explore?categoria=${c.slug}`}
            className="h-9 shrink-0 rounded-full border border-border bg-card px-4 text-[13px] font-medium leading-9 transition-colors hover:bg-muted active:scale-95"
          >
            {c.name}
          </Link>
        ))}
      </div>

      {/* Próximo turno: lo que el cliente viene a chequear */}
      {nextAppt ? (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="t-caption text-muted-foreground">
              Tu próximo turno
            </h2>
            <Link
              href="/client/appointments"
              className="-mr-2 flex min-h-9 items-center rounded-lg px-2 text-[13px] font-medium text-primary hover:bg-muted"
            >
              Ver todos
            </Link>
          </div>
          <AppointmentRow appt={nextAppt} />
        </section>
      ) : apptsQuery.isLoading ? (
        <ListSkeleton count={1} />
      ) : (
        <EmptyState
          icon={CalendarClock}
          title="No tenés turnos activos"
          description="Buscá a tu profesional y pedí tu próximo turno."
          action={<LinkButton href="/client/explore">Buscar profesional</LinkButton>}
        />
      )}

      {/* Profesionales cerca */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 t-caption text-muted-foreground">
            <MapPin className="size-3.5" /> Cerca tuyo
          </h2>
          <Link
            href="/client/explore"
            className="-mr-2 flex min-h-9 items-center rounded-lg px-2 text-[13px] font-medium text-primary hover:bg-muted"
          >
            Ver mapa
          </Link>
        </div>

        {nearbyQuery.isLoading ? (
          <ListSkeleton count={3} />
        ) : (nearbyQuery.data ?? []).length === 0 ? (
          <EmptyState title="Todavía no hay profesionales en tu zona" className="py-8" />
        ) : (
          <div className="space-y-2">
            {(nearbyQuery.data ?? []).map((p) => {
              const [first, last] = p.displayName.split(" ");
              const rating = Number(p.averageRating);
              return (
                <Link
                  key={p.id}
                  href={`/pro/${p.slug}`}
                  className="interactive flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-card"
                >
                  <span className="size-12 shrink-0 overflow-hidden rounded-xl bg-accent">
                    {p.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.avatarUrl} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-[13px] font-semibold text-accent-foreground">
                        {initials(first, last)}
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="t-heading flex items-center gap-1 truncate">
                      {p.displayName}
                      {p.isVerified ? <BadgeCheck className="size-3.5 shrink-0 text-primary" /> : null}
                    </p>
                    <p className="truncate text-[12px] text-muted-foreground">
                      {p.categories.map((c) => c.name).join(" · ")}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 text-[12px] text-muted-foreground">
                      {rating > 0 ? (
                        <span className="flex items-center gap-0.5 font-medium text-foreground">
                          <Star className="size-3 fill-foreground" /> {rating.toFixed(1)}
                        </span>
                      ) : (
                        <span>Nuevo</span>
                      )}
                      {p.distanceKm !== null ? (
                        <span>
                          {p.distanceKm < 1
                            ? `${Math.round(p.distanceKm * 1000)} m`
                            : `${p.distanceKm.toFixed(1)} km`}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  {p.priceFrom ? (
                    <div className="shrink-0 text-right">
                      <p className="text-[12px] text-muted-foreground">desde</p>
                      <p className="text-[14px] font-bold">{formatMoney(p.priceFrom)}</p>
                    </div>
                  ) : null}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Fidelidad */}
      <Link
        href="/client/rewards"
        className="interactive flex items-center gap-4 rounded-2xl border border-border bg-gradient-to-br from-accent/60 to-card p-4 shadow-card"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Gift className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">
            {formatNumber(gamiQuery.data?.pointsBalance ?? 0)} puntos ·{" "}
            {gamiQuery.data ? tierLabels[gamiQuery.data.level] : "—"}
          </span>
          <span className="block text-[12px] leading-snug text-muted-foreground">
            Canjealos por descuentos en tu próximo turno
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>

      {(favoritesQuery.data ?? []).length > 0 ? (
        <Link
          href="/client/favorites"
          className="interactive flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-card"
        >
          <Heart className="size-5 shrink-0 text-destructive" />
          <span className="flex-1 text-[14px] font-medium">
            {favoritesQuery.data?.length} profesionales favoritos
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}
    </div>
  );
}
