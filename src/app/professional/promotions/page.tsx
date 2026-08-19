"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { PromotionFormDialog } from "@/components/professional/promotion-form-dialog";
import { apiErrorMessage } from "@/lib/api/client";
import { promotionsApi } from "@/lib/api/promotions";
import { formatDate } from "@/lib/format";

export default function ProfessionalPromotionsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["promotions", "mine"], queryFn: () => promotionsApi.mine() });

  const removeMutation = useMutation({
    mutationFn: (id: string) => promotionsApi.remove(id),
    onSuccess: () => {
      toast.success("Promoción eliminada");
      queryClient.invalidateQueries({ queryKey: ["promotions", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No se pudo eliminar (¿ya tiene canjes?).")),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promociones"
        description="Descuentos que vos financiás para atraer clientes."
        actions={<PromotionFormDialog />}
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
                  <div>
                    <p className="text-sm font-medium">{p.title}</p>
                    <p className="font-mono text-xs text-muted-foreground">{p.promoCode}</p>
                  </div>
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
                <p className="text-lg font-semibold text-primary">
                  {p.discountType === "PERCENTAGE" ? `${Number(p.discountValue)}%` : `$${Number(p.discountValue)}`} OFF
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {formatDate(p.startsAt)} → {formatDate(p.endsAt)}
                  </span>
                  {p.maxRedemptions ? <Badge variant="secondary">máx. {p.maxRedemptions}</Badge> : null}
                  {p._count ? <Badge variant="outline">{p._count.appointments} usos</Badge> : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
