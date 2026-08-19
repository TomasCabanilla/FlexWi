"use client";

import { useQuery } from "@tanstack/react-query";
import { Gavel } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ResolveDisputeDialog } from "@/components/admin/resolve-dispute-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { adminApi } from "@/lib/api/admin";
import { formatDateTime, formatMoney } from "@/lib/format";

export default function AdminDisputesPage() {
  const query = useQuery({ queryKey: ["admin", "disputes"], queryFn: () => adminApi.disputes() });

  return (
    <div className="space-y-6">
      <PageHeader title="Disputas" description="Bloques de alquiler en discusión entre dueño y profesional." />
      {query.isLoading ? (
        <ListSkeleton count={4} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState icon={Gavel} title="No hay disputas abiertas" />
      ) : (
        <div className="space-y-2">
          {query.data.map((d) => (
            <Card key={d.id}>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-medium">
                    {d.space.name} — {d.space.venue.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(d.startDatetime)} → {formatDateTime(d.endDatetime)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Reservado: {d.bookedHours} h · Real: {d.actualHours ?? "—"} h · {formatMoney(d.totalAmount)}
                  </p>
                </div>
                <ResolveDisputeDialog bookingId={d.id} bookedHours={d.bookedHours} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
