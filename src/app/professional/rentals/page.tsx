"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogIn, LogOut, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ExtendRentalDialog } from "@/components/professional/extend-rental-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";
import { formatDateTime, formatMoney } from "@/lib/format";
import { spaceBookingStatusMeta } from "@/lib/status-meta";
import { toast } from "sonner";

export default function ProfessionalRentalsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["rentals", "mine"], queryFn: () => rentalsApi.mine() });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
  }

  const checkInMutation = useMutation({
    mutationFn: (id: string) => rentalsApi.checkIn(id),
    onSuccess: () => {
      toast.success("Check-in registrado");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const checkOutMutation = useMutation({
    mutationFn: (id: string) => rentalsApi.checkOut(id),
    onSuccess: () => {
      toast.success("Check-out registrado");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => rentalsApi.cancel(id),
    onSuccess: () => {
      toast.success("Reserva cancelada");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Mis alquileres" description="Bloques de espacio que reservaste, con o sin cliente." />
      {query.isLoading ? (
        <ListSkeleton count={4} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState  title="Todavía no alquilaste ningún espacio" />
      ) : (
        <div className="space-y-2">
          {query.data.map((b) => (
            <Card key={b.id}>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{b.space?.venue.name ?? "Espacio"}</p>
                    <StatusBadge map={spaceBookingStatusMeta} status={b.status} />
                  </div>
                  {b.space ? <p className="text-xs text-muted-foreground">{b.space.name} — {b.space.venue.address}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(b.startDatetime)} → {formatDateTime(b.endDatetime)}
                  </p>
                  <p className="text-xs font-medium">{formatMoney(b.totalAmount)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {b.status === "CONFIRMED" ? (
                    <>
                      <Button size="sm" disabled={checkInMutation.isPending} onClick={() => checkInMutation.mutate(b.id)}>
                        <LogIn className="size-3.5" /> Check-in
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(b.id)}
                      >
                        <X className="size-3.5" /> Cancelar
                      </Button>
                    </>
                  ) : null}
                  {b.status === "IN_PROGRESS" ? (
                    <>
                      <Button size="sm" disabled={checkOutMutation.isPending} onClick={() => checkOutMutation.mutate(b.id)}>
                        <LogOut className="size-3.5" /> Check-out
                      </Button>
                      <ExtendRentalDialog
                        bookingId={b.id}
                        currentEnd={b.endDatetime}
                        pricePerHour={b.pricePerHour}
                      />
                    </>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
