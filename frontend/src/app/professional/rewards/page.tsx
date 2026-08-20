"use client";

import { useQuery } from "@tanstack/react-query";
import { History, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton, PageSpinner } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { proRewardsApi } from "@/lib/api/pro-rewards";
import { formatDate, formatMoney } from "@/lib/format";
import { tierLabels } from "@/lib/status-meta";

const reasonLabel: Record<string, string> = {
  ACCRUAL_COMMISSION: "Crédito ganado",
  REDEEM_RENTAL: "Usado en alquiler",
  EXPIRE: "Vencido",
  CLAWBACK: "Revertido (reembolso)",
  REDEEM_REVERSAL: "Devuelto",
  ADJUSTMENT: "Ajuste",
};

export default function ProfessionalRewardsPage() {
  const summaryQuery = useQuery({ queryKey: ["pro-rewards", "me"], queryFn: () => proRewardsApi.me() });
  const ledgerQuery = useQuery({ queryKey: ["pro-rewards", "ledger"], queryFn: () => proRewardsApi.myLedger() });

  if (summaryQuery.isLoading) return <PageSpinner />;
  const s = summaryQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader title="Premios" description="Créditos de alquiler por tu volumen de facturación, sin bajar tu comisión." />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 py-5">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Star className="size-5" />
              </div>
              <div>
                <p className="text-2xl font-semibold leading-none">{s ? tierLabels[s.tier] : "—"}</p>
                <p className="text-xs text-muted-foreground">tu nivel</p>
              </div>
              {s && !s.eligibleToAccrue ? (
                <Badge variant="outline" className="ml-auto border-transparent bg-warning/20 text-warning-foreground">
                  Acumulación pausada
                </Badge>
              ) : null}
            </div>
            {s?.nextTier ? (
              <p className="text-xs text-muted-foreground">
                {s.apptsToNextTier} turnos más para llegar a {tierLabels[s.nextTier]}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">¡Nivel máximo!</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-1 py-5">
            <p className="text-2xl font-semibold leading-none">{formatMoney(s?.rentalCreditBalance ?? 0)}</p>
            <p className="text-xs text-muted-foreground">saldo de crédito para alquiler</p>
            <p className="pt-2 text-xs text-muted-foreground">
              Tasa actual: {s ? Math.round(s.grantRate * 100) : 0}% de tu comisión generada
            </p>
          </CardContent>
        </Card>
      </div>

      {s?.eligibleToAccrue === false ? (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="py-4 text-sm text-muted-foreground">
            {Number(s.rentalCreditBalance) > 0
              ? "Podés usar el saldo que ya tenés, pero no vas a sumar créditos nuevos hasta estar verificado, con rating ≥ 4.5 y al menos 20 reseñas."
              : "Para empezar a acumular créditos necesitás estar verificado, con rating ≥ 4.5 y al menos 20 reseñas."}
          </CardContent>
        </Card>
      ) : null}

      <div>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <History className="size-4" /> Movimientos
        </h2>
        {ledgerQuery.isLoading ? (
          <ListSkeleton count={4} />
        ) : !ledgerQuery.data || ledgerQuery.data.length === 0 ? (
          <EmptyState title="Todavía no tenés movimientos" />
        ) : (
          <div className="space-y-1.5">
            {ledgerQuery.data.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{reasonLabel[l.reason] ?? l.reason}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(l.createdAt)}</p>
                </div>
                <span className={Number(l.creditDelta) >= 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
                  {Number(l.creditDelta) >= 0 ? "+" : ""}
                  {formatMoney(l.creditDelta)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
