"use client";

import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { PageSpinner } from "@/components/shared/loading";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";
import { appointmentStatusMeta } from "@/lib/status-meta";

export default function ProfessionalAnalyticsPage() {
  const query = useQuery({ queryKey: ["analytics", "professional"], queryFn: () => analyticsApi.professional() });

  if (query.isLoading) return <PageSpinner />;
  const a = query.data;
  if (!a) return null;

  const chartData = a.byStatus.map((s) => ({
    name: appointmentStatusMeta[s.status]?.label ?? s.status,
    count: s.count,
  }));

  return (
    <div className="space-y-6">
      <PageHeader title="Analíticas" description="Últimos 30 días." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Turnos completados" value={formatNumber(a.completedAppointments)} />
        <StatCard label="Facturación bruta" value={formatMoney(a.grossServiceValue)} />
        <StatCard label="Comisión estimada" value={formatMoney(a.estimatedCommission)} sub={`${(a.commissionRate * 100).toFixed(0)}%`} />
        <StatCard label="Neto estimado" value={formatMoney(a.estimatedNet)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Rating" value={a.averageRating.toFixed(1)} sub={`${a.totalReviews} reseñas`} />
        <StatCard label="Tasa de no-show" value={`${(a.noShowRate * 100).toFixed(1)}%`} />
        <StatCard label="Nivel de comisión" value={a.commissionTier} />
      </div>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Turnos por estado</h2>
        </CardHeader>
        <CardContent className="h-72">
          {chartData.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay datos suficientes.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "var(--popover-foreground)",
                  }}
                />
                <Bar dataKey="count" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card>
      <CardContent className="space-y-0.5 py-5">
        <p className="text-xl font-semibold leading-tight">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
        {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
      </CardContent>
    </Card>
  );
}
