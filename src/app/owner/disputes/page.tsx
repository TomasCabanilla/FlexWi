"use client";

import { useQuery } from "@tanstack/react-query";
import { Gavel } from "lucide-react";
import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OpenDisputeDialog } from "@/components/owner/open-dispute-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { venuesApi } from "@/lib/api/venues";
import { formatDateTime, formatMoney } from "@/lib/format";
import { disputeStatusMeta, spaceBookingStatusMeta } from "@/lib/status-meta";

export default function OwnerDisputesPage() {
  const [venueId, setVenueId] = useState<string | undefined>();
  const venuesQuery = useQuery({ queryKey: ["venues", "mine"], queryFn: () => venuesApi.listMine() });

  useEffect(() => {
    if (!venueId && venuesQuery.data && venuesQuery.data.length > 0) setVenueId(venuesQuery.data[0].id);
  }, [venuesQuery.data, venueId]);

  const bookingsQuery = useQuery({
    queryKey: ["venue", venueId, "bookings"],
    queryFn: () => venuesApi.listBookings(venueId as string),
    enabled: !!venueId,
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Disputas y ocupación" description="Reservas de tus espacios. Abrí una disputa si algo no coincide." />

      {venuesQuery.data && venuesQuery.data.length > 0 ? (
        <Select value={venueId} onValueChange={(v) => setVenueId(v ?? undefined)}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue placeholder="Elegí un local" />
          </SelectTrigger>
          <SelectContent>
            {venuesQuery.data.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {v.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}

      {bookingsQuery.isLoading ? (
        <ListSkeleton count={4} />
      ) : !bookingsQuery.data || bookingsQuery.data.length === 0 ? (
        <EmptyState icon={Gavel} title="No hay reservas para este local todavía" />
      ) : (
        <div className="space-y-2">
          {bookingsQuery.data.map((b) => (
            <Card key={b.id}>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">
                      {b.professional.user.firstName} {b.professional.user.lastName}
                    </p>
                    <StatusBadge map={spaceBookingStatusMeta} status={b.status} />
                    {b.disputeStatus !== "NONE" ? <StatusBadge map={disputeStatusMeta} status={b.disputeStatus} /> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{b.space.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(b.startDatetime)} → {formatDateTime(b.endDatetime)}
                  </p>
                  <p className="text-xs font-medium">{formatMoney(b.totalAmount)}</p>
                </div>
                {b.disputeStatus === "NONE" ? (
                  <OpenDisputeDialog bookingId={b.id} venueId={venueId as string} />
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
