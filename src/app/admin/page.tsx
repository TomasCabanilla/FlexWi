"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileCheck2, Gavel, ShieldCheck, Star, Users } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/shared/link-button";
import { PageHeader } from "@/components/shared/page-header";
import { PageSpinner } from "@/components/shared/loading";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";

export default function AdminHomePage() {
  const query = useQuery({ queryKey: ["analytics", "admin"], queryFn: () => analyticsApi.admin() });

  if (query.isLoading) return <PageSpinner />;
  const a = query.data;
  if (!a) return null;

  return (
    <div className="space-y-6">
      <PageHeader title="Panel de administración" description="Panorama general de la plataforma (últimos 30 días)." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label="Usuarios" value={formatNumber(a.users.byStatus.reduce((s, u) => s + u.count, 0))} />
        <StatCard icon={ShieldCheck} label="Locales/espacios activos" value={`${a.catalog.activeVenues} / ${a.catalog.activeSpaces}`} />
        <StatCard icon={Star} label="GMV servicios" value={formatMoney(a.money.serviceGmv, { compact: true })} />
        <StatCard icon={Gavel} label="Ingresos alquiler" value={formatMoney(a.money.rentalRevenue, { compact: true })} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-2 text-sm">
              <AlertTriangle className="size-4 text-warning-foreground" />
              {a.queues.openDisputes} disputas abiertas
            </div>
            <LinkButton href="/admin/disputes" size="sm" variant="outline">
              Ver
            </LinkButton>
          </CardContent>
        </Card>
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-2 text-sm">
              <FileCheck2 className="size-4 text-warning-foreground" />
              {a.queues.pendingKycDocuments} KYC pendientes
            </div>
            <LinkButton href="/admin/kyc" size="sm" variant="outline">
              Ver
            </LinkButton>
          </CardContent>
        </Card>
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-2 text-sm">
              <Users className="size-4 text-warning-foreground" />
              {a.queues.pendingRoleRequests} roles pendientes
            </div>
            <LinkButton href="/admin/roles" size="sm" variant="outline">
              Ver
            </LinkButton>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Usuarios por rol activo</h2>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-4">
          {a.users.byActiveRole.map((r) => (
            <div key={r.role} className="text-sm">
              <span className="font-semibold">{r.count}</span> <span className="text-muted-foreground">{r.role}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Reseñas y fidelidad</h2>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-6 text-sm">
          <span>
            <span className="font-semibold">{a.reviews.count}</span> <span className="text-muted-foreground">reseñas</span>
          </span>
          <span>
            <span className="font-semibold">{a.reviews.avgRating.toFixed(1)}</span> <span className="text-muted-foreground">rating promedio</span>
          </span>
          <span>
            <span className="font-semibold">{formatNumber(a.loyalty.outstandingPoints)}</span>{" "}
            <span className="text-muted-foreground">puntos vivos</span>
          </span>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-5">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" />
        </div>
        <div>
          <p className="text-xl font-semibold leading-none">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}
