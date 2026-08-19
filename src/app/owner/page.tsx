"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, CalendarClock, Clock, DollarSign, Gavel, Plus } from "lucide-react";
import Link from "next/link";
import { OnboardOwner } from "@/components/owner/onboard-owner";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkButton } from "@/components/shared/link-button";
import { ListSkeleton, PageSpinner } from "@/components/shared/loading";
import { StatusBadge } from "@/components/shared/status-badge";
import { analyticsApi } from "@/lib/api/analytics";
import { ownersApi, venuesApi } from "@/lib/api/venues";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney, formatNumber, formatTime } from "@/lib/format";
import { spaceBookingStatusMeta } from "@/lib/status-meta";

export default function OwnerHomePage() {
  const { user } = useAuth();

  const profileQuery = useQuery({ queryKey: ["owner", "me"], queryFn: () => ownersApi.myProfile(), retry: false });
  const enabled = !!profileQuery.data;

  const venuesQuery = useQuery({ queryKey: ["venues", "mine"], queryFn: () => venuesApi.listMine(), enabled });
  const analyticsQuery = useQuery({ queryKey: ["analytics", "owner"], queryFn: () => analyticsApi.owner(), enabled });

  const venues = venuesQuery.data ?? [];
  const firstVenueId = venues[0]?.id;

  // Reservas del primer local: sirve como "qué pasa hoy en mi local" sin pedir otra pantalla.
  const bookingsQuery = useQuery({
    queryKey: ["venue", firstVenueId, "bookings"],
    queryFn: () => venuesApi.listBookings(firstVenueId as string),
    enabled: !!firstVenueId,
  });

  if (profileQuery.isLoading) return <PageSpinner />;
  if (profileQuery.isError) return <OnboardOwner />;

  const today = new Date().toDateString();
  const todayBookings = (bookingsQuery.data ?? [])
    .filter((b) => new Date(b.startDatetime).toDateString() === today && b.status !== "CANCELLED")
    .sort((a, b) => +new Date(a.startDatetime) - +new Date(b.startDatetime));
  const openDisputes = (bookingsQuery.data ?? []).filter((b) => b.disputeStatus === "OPEN").length;
  const a = analyticsQuery.data;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="t-display">Hola, {user?.firstName ?? ""} 👋</h1>
        <p className="t-body mt-1 text-muted-foreground">{profileQuery.data?.businessName}</p>
      </header>

      {openDisputes > 0 ? (
        <Link
          href="/owner/disputes"
          className="interactive flex items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive text-white">
            <Gavel className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">
              {openDisputes === 1 ? "Tenés una disputa abierta" : `${openDisputes} disputas abiertas`}
            </span>
            <span className="block text-[13px] text-muted-foreground">Revisala antes de que la resuelva la plataforma</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {/* Qué pasa hoy: lo primero que quiere ver un dueño al abrir la app */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 t-caption text-muted-foreground">
            <CalendarClock className="size-3.5" /> Hoy en tu local
          </h2>
          {venues.length > 1 ? (
            <Link
              href="/owner/disputes"
              className="-mr-2 flex min-h-9 items-center rounded-lg px-2 text-[13px] font-medium text-primary hover:bg-muted"
            >
              Ver todos
            </Link>
          ) : null}
        </div>

        {bookingsQuery.isLoading ? (
          <ListSkeleton count={2} />
        ) : todayBookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center">
            <p className="text-[14px] font-medium">Sin reservas para hoy</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Revisá que tus espacios tengan horarios cargados.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {todayBookings.slice(0, 4).map((b) => (
              <div key={b.id} className="rounded-2xl border border-border bg-card p-3.5 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold leading-tight">
                      {b.professional.user.firstName} {b.professional.user.lastName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-muted-foreground">
                      <Clock className="size-3 shrink-0" />
                      {formatTime(b.startDatetime)}–{formatTime(b.endDatetime)} · {b.space.name}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[14px] font-bold">{formatMoney(b.totalAmount)}</p>
                    <StatusBadge map={spaceBookingStatusMeta} status={b.status} className="mt-1" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Resumen económico */}
      <section>
        <h2 className="mb-2 t-caption text-muted-foreground">
          Últimos 30 días
        </h2>
        <div className="grid grid-cols-3 gap-2.5">
          <Tile icon={DollarSign} value={formatMoney(a?.grossRentalRevenue ?? 0, { compact: true })} label="ingresos" />
          <Tile icon={CalendarClock} value={formatNumber(a?.totalBookings ?? 0)} label="reservas" />
          <Tile icon={Clock} value={formatNumber(a?.rentalHours ?? 0)} label="horas" />
        </div>
        <Link
          href="/owner/analytics"
          className="mt-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-[13px] font-medium transition-colors hover:bg-muted"
        >
          Ver analíticas completas <ArrowRight className="size-3.5" />
        </Link>
      </section>

      {/* Locales */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 t-caption text-muted-foreground">
            <Building2 className="size-3.5" /> Mis locales
          </h2>
          <Link
            href="/owner/venues"
            className="-mr-2 flex min-h-9 items-center rounded-lg px-2 text-[13px] font-medium text-primary hover:bg-muted"
          >
            Gestionar
          </Link>
        </div>

        {venues.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Todavía no publicaste ningún local"
            description="Publicá tu primer espacio y empezá a recibir reservas."
            action={
              <LinkButton href="/owner/venues">
                <Plus className="size-4" /> Crear local
              </LinkButton>
            }
          />
        ) : (
          <div className="space-y-2">
            {venues.slice(0, 3).map((v) => (
              <Link
                key={v.id}
                href={`/owner/venues/${v.id}`}
                className="interactive flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-card"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <Building2 className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{v.name}</span>
                  <span className="block truncate text-[12px] text-muted-foreground">
                    {v.address}, {v.city}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Tile({ icon: Icon, value, label }: { icon: typeof Clock; value: string; label: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3 shadow-card">
      <Icon className="size-[18px] text-primary" />
      <p className="mt-1.5 truncate text-[20px] font-bold leading-none tracking-[-0.02em]">{value}</p>
      <p className="mt-1 truncate text-[12px] text-muted-foreground">{label}</p>
    </div>
  );
}
