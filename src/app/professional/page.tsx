"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ClipboardList,
  Copy,
  DollarSign,
  LogIn,
  LogOut,
  Star,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OnboardProfessional } from "@/components/professional/onboard-professional";
import { QuickSpaceFinder } from "@/components/professional/quick-space-finder";
import { PageSpinner } from "@/components/shared/loading";
import { analyticsApi } from "@/lib/api/analytics";
import { appointmentsApi } from "@/lib/api/appointments";
import { professionalsApi } from "@/lib/api/professionals";
import { rentalsApi } from "@/lib/api/rentals";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function ProfessionalHomePage() {
  const { user } = useAuth();

  const profileQuery = useQuery({
    queryKey: ["professional", "me"],
    queryFn: () => professionalsApi.myProfile(),
    retry: false,
  });
  const enabled = !!profileQuery.data;

  const incomingQuery = useQuery({
    queryKey: ["appointments", "incoming"],
    queryFn: () => appointmentsApi.incoming(),
    enabled,
  });
  const rentalsQuery = useQuery({
    queryKey: ["rentals", "mine"],
    queryFn: () => rentalsApi.mine(),
    enabled,
  });
  const analyticsQuery = useQuery({
    queryKey: ["analytics", "professional"],
    queryFn: () => analyticsApi.professional(),
    enabled,
  });

  if (profileQuery.isLoading) return <PageSpinner />;
  if (profileQuery.isError) return <OnboardProfessional />;

  const profile = profileQuery.data;
  const pending = incomingQuery.data?.length ?? 0;
  const rentals = rentalsQuery.data ?? [];
  const inProgress = rentals.find((r) => r.status === "IN_PROGRESS");
  // Próximo bloque confirmado que todavía no empezó.
  const nextRental = rentals
    .filter((r) => r.status === "CONFIRMED" && new Date(r.startDatetime) > new Date())
    .sort((a, b) => +new Date(a.startDatetime) - +new Date(b.startDatetime))[0];

  const publicUrl = `flexwi.com/pro/${profile?.publicSlug}`;

  return (
    <div className="space-y-5">
      {/* Saludo + link público */}
      <header>
        <h1 className="t-display">Hola, {user?.firstName ?? ""} 👋</h1>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(`https://${publicUrl}`);
            toast.success("Link copiado");
          }}
          className="-mx-2 mt-0.5 flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          Tu link: <span className="font-medium">{publicUrl}</span>
          <Copy className="size-3.5 shrink-0" />
        </button>
      </header>

      {/* Lo urgente primero: bloque en curso o solicitudes esperando respuesta */}
      {inProgress ? (
        <Link
          href="/professional/rentals"
          className="interactive flex items-center gap-3 rounded-2xl border border-success/40 bg-success/5 p-4"
        >
          {/* Blanco explícito: --success-foreground está calibrado para el tinte (bg-success/15),
              no para el color sólido. Sobre sólido, blanco da 5.15:1. */}
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success text-white">
            <LogOut className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">Tenés un bloque en curso</span>
            <span className="block truncate text-[13px] text-muted-foreground">
              {inProgress.space?.venue.name} · termina {formatTime(inProgress.endDatetime)}
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {pending > 0 ? (
        <Link
          href="/professional/appointments"
          className="interactive flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4"
        >
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ClipboardList className="size-5" />
            <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
              {pending}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">
              {pending === 1 ? "Un cliente te está esperando" : `${pending} clientes te están esperando`}
            </span>
            <span className="block text-[13px] text-muted-foreground">
              Elegí dónde atenderlos antes de que venza
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {/* Reserva rápida de espacio */}
      <QuickSpaceFinder />

      {/* Próximo bloque reservado */}
      {nextRental ? (
        <Link
          href="/professional/rentals"
          className="interactive flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-card"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <LogIn className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-muted-foreground">Tu próximo bloque</span>
            <span className="block truncate text-[14px] font-semibold">
              {nextRental.space?.venue.name} · {formatTime(nextRental.startDatetime)}
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {/* Resumen del mes */}
      <section>
        <h2 className="mb-2 t-caption text-muted-foreground">
          Últimos 30 días
        </h2>
        <div className="grid grid-cols-3 gap-2.5">
          <StatTile
            icon={ClipboardList}
            value={String(analyticsQuery.data?.completedAppointments ?? 0)}
            label="turnos"
          />
          <StatTile
            icon={DollarSign}
            value={formatMoney(analyticsQuery.data?.estimatedNet ?? 0, { compact: true })}
            label="neto"
          />
          <StatTile
            icon={Star}
            value={(analyticsQuery.data?.averageRating ?? 0).toFixed(1)}
            label={`${analyticsQuery.data?.totalReviews ?? 0} reseñas`}
          />
        </div>
      </section>

      {/* Perfil público */}
      <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">Tu perfil público</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {profile?.isVerified ? (
                <Badge variant="outline" className="border-transparent bg-success/15 text-success">
                  Verificado
                </Badge>
              ) : (
                "Completá tus datos para que te encuentren"
              )}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              nativeButton={false}
              render={<Link href={`/pro/${profile?.publicSlug}`} />}
            >
              Ver
            </Button>
            <Button
              size="sm"
              className="rounded-xl"
              nativeButton={false}
              render={<Link href="/professional/profile" />}
            >
              Editar
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function StatTile({
  icon: Icon,
  value,
  label,
  className,
}: {
  icon: typeof Star;
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-border bg-card p-3 shadow-card", className)}>
      <Icon className="size-[18px] text-primary" />
      <p className="mt-1.5 truncate text-[20px] font-bold leading-none tracking-[-0.02em]">{value}</p>
      <p className="mt-1 truncate text-[12px] text-muted-foreground">{label}</p>
    </div>
  );
}
