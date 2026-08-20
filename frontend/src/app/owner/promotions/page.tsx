"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RentalPromoFormDialog } from "@/components/owner/rental-promo-form-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { apiErrorMessage } from "@/lib/api/client";
import { promotionsApi } from "@/lib/api/promotions";
import { formatDate } from "@/lib/format";

const promoTypeLabels: Record<string, string> = {
  PCT_OFF: "% de descuento",
  FIXED_OFF: "Monto fijo",
  FIRST_HOUR_FREE: "1ª hora gratis",
  FIRST_N_HOURS_FREE: "Primeras N horas gratis",
};

export default function OwnerPromotionsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["promotions", "rental", "mine"], queryFn: () => promotionsApi.myRental() });

  const removeMutation = useMutation({
    mutationFn: (id: string) => promotionsApi.removeRental(id),
    onSuccess: () => {
      toast.success("Promoción eliminada");
      queryClient.invalidateQueries({ queryKey: ["promotions", "rental", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No se pudo eliminar (¿ya tiene canjes?).")),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promociones de alquiler"
        description="Descuentos que vos financiás para atraer profesionales a tus espacios."
        actions={<RentalPromoFormDialog />}
      />
      {query.isLoading ? (
        <ListSkeleton count={3} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState icon={BadgePercent} title="Todavía no creaste promociones" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {query.data.map((p) => (
            <Card key={p.id}>
              <CardContent className="space-y-2 py-4">
                <div className="flex items-start justify-between">
                  <p className="text-sm font-medium">{p.title}</p>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Eliminar"
                    disabled={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(p.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <p className="text-sm text-primary">{promoTypeLabels[p.promoType]} · {Number(p.value)}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {formatDate(p.startsAt)} → {formatDate(p.endsAt)}
                  </span>
                  {!p.isActive ? <Badge variant="secondary">Inactiva</Badge> : null}
                  {p._count ? <Badge variant="outline">{p._count.redemptions} usos</Badge> : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
