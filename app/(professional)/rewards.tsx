import { useQuery } from "@tanstack/react-query";
import { History, Star } from "lucide-react-native";
import { View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import { tierLabels } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { proRewardsApi } from "@/lib/api/pro-rewards";
import { formatDate, formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";

const REASON_LABEL: Record<string, string> = {
  ACCRUAL_COMMISSION: "Crédito ganado",
  REDEEM_RENTAL: "Usado en alquiler",
  EXPIRE: "Vencido",
  CLAWBACK: "Revertido (reembolso)",
  REDEEM_REVERSAL: "Devuelto",
  ADJUSTMENT: "Ajuste",
};

/**
 * Premios del profesional: créditos de alquiler por volumen de facturación.
 *
 * No baja la comisión — acuña crédito para pagar espacios. Es la diferencia importante y
 * por eso está escrita en la pantalla: si se leyera como "descuento de comisión", el
 * profesional esperaría ver otro número en su liquidación.
 */
export default function ProfessionalRewards() {
  const summaryQuery = useQuery({
    queryKey: ["pro-rewards", "me"],
    queryFn: () => proRewardsApi.me(),
  });
  const ledgerQuery = useQuery({
    queryKey: ["pro-rewards", "ledger"],
    queryFn: () => proRewardsApi.myLedger(),
  });

  if (summaryQuery.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Premios" back />
        <ScreenLoader />
      </Screen>
    );
  }

  const s = summaryQuery.data;

  return (
    <Screen>
      <ScreenHeader
        title="Premios"
        description="Créditos de alquiler por tu volumen, sin tocar tu comisión."
        back
      />

      <ScreenScroll
        refreshing={summaryQuery.isFetching && !summaryQuery.isLoading}
        onRefresh={() => {
          void summaryQuery.refetch();
          void ledgerQuery.refetch();
        }}
      >
        <Card className="gap-3 p-5">
          <View className="flex-row items-center gap-3">
            <View className="size-12 items-center justify-center rounded-2xl bg-accent">
              <Star size={22} color={colors.accentForeground} />
            </View>
            <View className="min-w-0 flex-1">
              <Text variant="title">{s ? tierLabels[s.tier] : "—"}</Text>
              <Text variant="label" muted>
                tu nivel
              </Text>
            </View>
            {s && !s.eligibleToAccrue ? <Badge tone="warning">Acumulación pausada</Badge> : null}
          </View>

          <Text variant="label" muted>
            {s?.nextTier
              ? `${s.apptsToNextTier} turnos más para llegar a ${tierLabels[s.nextTier]}`
              : "¡Nivel máximo!"}
          </Text>
        </Card>

        <Card className="gap-1 p-5">
          <Text variant="display" className="text-primary">
            {formatMoney(s?.rentalCreditBalance ?? 0)}
          </Text>
          <Text variant="label" muted>
            saldo de crédito para alquiler
          </Text>
          <Text variant="label" muted className="mt-2">
            Tasa actual: {s ? Math.round(s.grantRate * 100) : 0}% de tu comisión generada
          </Text>
        </Card>

        {s?.eligibleToAccrue === false ? (
          <Card className="border-warning/40 bg-warning/5 p-4">
            <Text variant="label" muted>
              {Number(s.rentalCreditBalance) > 0
                ? "Podés usar el saldo que ya tenés, pero no vas a sumar créditos nuevos hasta estar verificado, con rating ≥ 4.5 y al menos 20 reseñas."
                : "Para empezar a acumular créditos necesitás estar verificado, con rating ≥ 4.5 y al menos 20 reseñas."}
            </Text>
          </Card>
        ) : null}

        <Section title="Movimientos">
          {ledgerQuery.isLoading ? (
            <CardListSkeleton rows={3} />
          ) : (ledgerQuery.data ?? []).length === 0 ? (
            <EmptyState icon={History} title="Todavía no tenés movimientos" />
          ) : (
            (ledgerQuery.data ?? []).map((l) => {
              const positive = Number(l.creditDelta) >= 0;
              return (
                <View
                  key={l.id}
                  className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-3"
                >
                  <View className="min-w-0 flex-1">
                    <Text variant="body" className="font-medium">
                      {REASON_LABEL[l.reason] ?? l.reason}
                    </Text>
                    <Text variant="label" muted>
                      {formatDate(l.createdAt)}
                    </Text>
                  </View>
                  <Text
                    variant="body"
                    className={positive ? "font-bold text-success" : "font-bold text-destructive"}
                  >
                    {positive ? "+" : ""}
                    {formatMoney(l.creditDelta)}
                  </Text>
                </View>
              );
            })
          )}
        </Section>
      </ScreenScroll>
    </Screen>
  );
}
