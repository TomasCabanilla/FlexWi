"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RewardFormDialog } from "@/components/admin/reward-form-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { apiErrorMessage } from "@/lib/api/client";
import { gamificationApi } from "@/lib/api/gamification";
import { formatMoney, formatNumber } from "@/lib/format";

export default function AdminRewardsPage() {
  const queryClient = useQueryClient();
  const rewardsQuery = useQuery({ queryKey: ["admin", "rewards"], queryFn: () => gamificationApi.adminRewards() });
  const liabilityQuery = useQuery({ queryKey: ["admin", "liability"], queryFn: () => gamificationApi.adminLiability() });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => gamificationApi.adminDeactivateReward(id),
    onSuccess: () => {
      toast.success("Recompensa dada de baja");
      queryClient.invalidateQueries({ queryKey: ["admin", "rewards"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Recompensas" description="Catálogo de canje de puntos." actions={<RewardFormDialog />} />

      {liabilityQuery.data ? (
        <Card>
          <CardContent className="flex flex-wrap gap-6 py-4 text-sm">
            <span>
              <span className="font-semibold">{formatNumber(liabilityQuery.data.outstandingPoints)}</span>{" "}
              <span className="text-muted-foreground">puntos vivos</span>
            </span>
            <span>
              <span className="font-semibold">{formatMoney(liabilityQuery.data.estimatedLiabilityArs)}</span>{" "}
              <span className="text-muted-foreground">pasivo estimado</span>
            </span>
            <span>
              <span className="font-semibold">{(liabilityQuery.data.breakagePct * 100).toFixed(0)}%</span>{" "}
              <span className="text-muted-foreground">breakage</span>
            </span>
          </CardContent>
        </Card>
      ) : null}

      {rewardsQuery.isLoading ? (
        <ListSkeleton count={4} />
      ) : !rewardsQuery.data || rewardsQuery.data.length === 0 ? (
        <EmptyState icon={Gift} title="Sin recompensas" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rewardsQuery.data.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-2 py-4">
                <div className="flex items-start justify-between">
                  <p className="text-sm font-medium">{r.name}</p>
                  {!r.isActive ? <Badge variant="secondary">Inactiva</Badge> : null}
                </div>
                <p className="text-lg font-semibold text-primary">
                  {r.discountPct ? `${Number(r.discountPct)}%` : r.value ? formatMoney(r.value) : ""}
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{formatNumber(r.pointsCost)} pts</span>
                  <div className="flex items-center gap-1">
                    <RewardFormDialog reward={r} />
                    {r.isActive ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Dar de baja"
                        disabled={deactivateMutation.isPending}
                        onClick={() => deactivateMutation.mutate(r.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
