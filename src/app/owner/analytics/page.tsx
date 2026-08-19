"use client";

import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { PageSpinner } from "@/components/shared/loading";
import { analyticsApi } from "@/lib/api/analytics";
import { formatMoney, formatNumber } from "@/lib/format";

const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export default function OwnerAnalyticsPage() {
  const query = useQuery({ queryKey: ["analytics", "owner"], queryFn: () => analyticsApi.owner() });
  const demandQuery = useQuery({ queryKey: ["analytics", "owner", "demand"], queryFn: () => analyticsApi.ownerDemand() });

  if (query.isLoading) return <PageSpinner />;
  const a = query.data;
  if (!a) return null;

  const venueChart = a.venues.map((v) => ({ name: v.name, ingresos: v.grossRevenue }));
  const demandChart = (demandQuery.data?.buckets ?? [])
    .slice(0, 10)
    .map((b) => ({ name: `${DAYS[b.dayOfWeek]} ${b.hour}h`, reservas: b.bookings }));

  return (
    <div className="space-y-6">
      <PageHeader title="Analíticas" description="Últimos 30 días." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Reservas" value={formatNumber(a.totalBookings)} />
        <StatCard label="Ingresos brutos" value={formatMoney(a.grossRentalRevenue)} />
        <StatCard label="Horas alquiladas" value={formatNumber(a.rentalHours)} />
        <StatCard label="Ticket promedio" value={formatMoney(a.avgTicket)} />
      </div>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Ingresos por local</h2>
        </CardHeader>
        <CardContent className="h-72">
          {venueChart.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay datos suficientes.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={venueChart}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} className="text-muted-foreground" />
                <YAxis tick={{ fontSize: 12 }} className="text-muted-foreground" />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="ingresos" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Horarios de mayor demanda</h2>
        </CardHeader>
        <CardContent className="h-72">
          {demandChart.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay datos suficientes.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={demandChart}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} className="text-muted-foreground" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} className="text-muted-foreground" />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="reservas" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="space-y-0.5 py-5">
        <p className="text-xl font-semibold leading-tight">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}
