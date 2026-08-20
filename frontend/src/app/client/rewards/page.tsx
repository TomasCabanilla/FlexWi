"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, History, Sparkles, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { apiErrorMessage } from "@/lib/api/client";
import { gamificationApi } from "@/lib/api/gamification";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { tierLabels } from "@/lib/status-meta";

const rewardTypeLabel: Record<string, string> = {
  DISCOUNT_PCT: "% de descuento",
  DISCOUNT_FIXED: "Descuento fijo",
  FREE_SERVICE: "Servicio gratis",
};

export default function ClientRewardsPage() {
  const queryClient = useQueryClient();

  const summaryQuery = useQuery({ queryKey: ["gamification", "me"], queryFn: () => gamificationApi.me() });
  const rewardsQuery = useQuery({ queryKey: ["gamification", "rewards"], queryFn: () => gamificationApi.rewards() });
  const historyQuery = useQuery({ queryKey: ["gamification", "history"], queryFn: () => gamificationApi.history() });
  const redemptionsQuery = useQuery({
    queryKey: ["gamification", "redemptions"],
    queryFn: () => gamificationApi.myRedemptions(),
  });

  const redeemMutation = useMutation({
    mutationFn: (id: string) => gamificationApi.redeem(id),
    onSuccess: () => {
      toast.success("¡Canjeado! Revisá tus recompensas.");
      queryClient.invalidateQueries({ queryKey: ["gamification"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos canjear la recompensa.")),
  });

  const spinMutation = useMutation({
    mutationFn: () => gamificationApi.spinWheel(),
    onSuccess: (res) => {
      toast.success(`¡Ganaste: ${res.prizeLabel}!`);
      queryClient.invalidateQueries({ queryKey: ["gamification"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "La ruleta no está disponible ahora.")),
  });

  const summary = summaryQuery.data;
  const progressPct =
    summary && summary.nextLevelAt ? Math.min(100, (summary.completedLast12mo / summary.nextLevelAt) * 100) : 100;

  return (
    <div className="space-y-6">
      <PageHeader title="Puntos y premios" description="Sumás puntos en cada turno completado." />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 py-5">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="size-5" />
              </div>
              <div>
                <p className="text-2xl font-semibold leading-none">{formatNumber(summary?.pointsBalance ?? 0)}</p>
                <p className="text-xs text-muted-foreground">puntos disponibles</p>
              </div>
              <Badge className="ml-auto" variant="secondary">
                {summary ? tierLabels[summary.level] : "—"}
              </Badge>
            </div>
            {summary?.nextLevelAt ? (
              <div className="space-y-1">
                <Progress value={progressPct} />
                <p className="text-xs text-muted-foreground">
                  {summary.toNextLevel} turnos más para subir de nivel
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">¡Llegaste al nivel máximo!</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <p className="text-sm font-medium">Ruleta de premios</p>
              <p className="text-xs text-muted-foreground">
                {summary ? `${summary.availableSpins} giros disponibles` : "—"}
              </p>
            </div>
            <Ticket className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <Button
              className="w-full"
              variant="outline"
              disabled={spinMutation.isPending}
              onClick={() => spinMutation.mutate()}
            >
              Girar la ruleta
            </Button>
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Gift className="size-4" /> Catálogo de recompensas
        </h2>
        {rewardsQuery.isLoading ? (
          <ListSkeleton count={3} />
        ) : !rewardsQuery.data || rewardsQuery.data.length === 0 ? (
          <EmptyState title="Sin recompensas por ahora" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rewardsQuery.data.map((r) => {
              const canAfford = (summary?.pointsBalance ?? 0) >= r.pointsCost;
              return (
                <Card key={r.id}>
                  <CardContent className="space-y-3 py-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{r.name}</p>
                      <p className="text-xs text-muted-foreground">{rewardTypeLabel[r.rewardType]}</p>
                      {r.discountPct ? (
                        <p className="text-lg font-semibold text-primary">{Number(r.discountPct)}% off</p>
                      ) : r.value ? (
                        <p className="text-lg font-semibold text-primary">{formatMoney(r.value)}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{formatNumber(r.pointsCost)} pts</span>
                      <Button
                        size="sm"
                        disabled={!canAfford || redeemMutation.isPending}
                        onClick={() => redeemMutation.mutate(r.id)}
                      >
                        Canjear
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <History className="size-4" /> Historial
        </h2>
        <Tabs defaultValue="points">
          <TabsList>
            <TabsTrigger value="points">Puntos</TabsTrigger>
            <TabsTrigger value="redemptions">Canjes</TabsTrigger>
          </TabsList>
          <TabsContent value="points" className="mt-3">
            {!historyQuery.data || historyQuery.data.length === 0 ? (
              <EmptyState title="Sin movimientos todavía" className="border-none py-8" />
            ) : (
              <div className="space-y-1.5">
                {historyQuery.data.map((h) => (
                  <div key={h.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{pointsReasonLabel(h.reason)}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(h.createdAt)}</p>
                    </div>
                    <span className={h.pointsDelta >= 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
                      {h.pointsDelta >= 0 ? "+" : ""}
                      {h.pointsDelta}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
          <TabsContent value="redemptions" className="mt-3">
            {!redemptionsQuery.data || redemptionsQuery.data.length === 0 ? (
              <EmptyState title="Todavía no canjeaste nada" className="border-none py-8" />
            ) : (
              <div className="space-y-1.5">
                {redemptionsQuery.data.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{r.reward?.name ?? "Recompensa"}</p>
                      <p className="text-xs text-muted-foreground">
                        Vence {formatDate(r.expiresAt)} {r.usedAt ? "· usada" : ""}
                      </p>
                    </div>
                    <span className="font-semibold text-muted-foreground">-{r.pointsSpent} pts</span>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function pointsReasonLabel(reason: string): string {
  switch (reason) {
    case "EARNED_APPOINTMENT":
      return "Puntos por turno completado";
    case "REDEEMED":
      return "Canje de recompensa";
    case "WHEEL_SPIN":
      return "Giro de ruleta";
    default:
      return "Ajuste";
  }
}
