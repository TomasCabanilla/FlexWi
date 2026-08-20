import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  History,
  Info,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react-native";
import { View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { tierLabels } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CardListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { proRewardsApi } from "@/lib/api/pro-rewards";
import { formatDate, formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { ProfessionalTier } from "@/lib/api/types";

const REASON_LABEL: Record<string, string> = {
  ACCRUAL_COMMISSION: "Crédito ganado",
  REDEEM_RENTAL: "Usado en alquiler",
  EXPIRE: "Vencido",
  CLAWBACK: "Revertido (reembolso)",
  REDEEM_REVERSAL: "Devuelto",
  ADJUSTMENT: "Ajuste",
};

/** Misma escalera que ve el cliente en su pantalla de puntos: la app cuenta un solo modelo de niveles. */
const TIERS: ProfessionalTier[] = ["BRONZE", "SILVER", "GOLD", "PLATINUM"];

/** Requisitos para acumular. Escritos como lista chequeable, no como un párrafo de disculpa. */
const REQUIREMENTS = ["Perfil verificado", "Rating de 4.5 o más", "Al menos 20 reseñas"];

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

  const s = summaryQuery.data;
  // El backend manda cuántos turnos faltan, no el umbral: el total del tramo es la suma de ambos.
  const tierTotal = s ? s.completedLast90d + s.apptsToNextTier : 0;
  const tierProgress = s && s.nextTier && tierTotal > 0 ? s.completedLast90d / tierTotal : 1;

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
        contentClassName="gap-6"
      >
        {summaryQuery.isLoading ? (
          <HeroSkeleton />
        ) : (
          <>
            {/* Saldo primero y en sólido: es lo que el profesional viene a mirar. */}
            <Card className="gap-4 border-primary bg-primary p-5">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <Wallet size={15} color={colors.primaryForeground} />
                    <Text variant="caption" className="text-primary-foreground" numberOfLines={1}>
                      CRÉDITO PARA ALQUILER
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    className="mt-1.5 text-[36px] font-bold leading-none tracking-tighter tabular-nums text-primary-foreground"
                  >
                    {formatMoney(s?.rentalCreditBalance ?? 0)}
                  </Text>
                  <Text variant="label" className="mt-1 text-primary-foreground">
                    se descuenta solo al pagar un espacio
                  </Text>
                </View>

                <View className="size-12 items-center justify-center rounded-2xl bg-primary-foreground/20">
                  <Star size={24} color={colors.primaryForeground} />
                </View>
              </View>

              <View className="flex-row gap-1.5">
                {TIERS.map((t) => {
                  const current = s ? t === s.tier : false;
                  const reached = s ? TIERS.indexOf(t) < TIERS.indexOf(s.tier) : false;
                  return (
                    <View
                      key={t}
                      className={
                        current
                          ? "flex-1 items-center rounded-full bg-primary-foreground py-1.5"
                          : reached
                            ? "flex-1 items-center rounded-full bg-primary-foreground/30 py-1.5"
                            : "flex-1 items-center rounded-full bg-primary-foreground/10 py-1.5"
                      }
                    >
                      <Text
                        numberOfLines={1}
                        className={
                          current
                            ? "text-[12px] font-bold text-primary"
                            : "text-[12px] font-semibold text-primary-foreground"
                        }
                      >
                        {tierLabels[t]}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <View className="gap-1.5">
                <Progress
                  value={tierProgress}
                  className="bg-primary-foreground/25"
                  barClassName="bg-primary-foreground"
                />
                <Text variant="label" className="text-primary-foreground">
                  {s?.nextTier
                    ? `${s.completedLast90d} turnos en 90 días · ${s.apptsToNextTier} más para ${tierLabels[s.nextTier]}`
                    : "Llegaste al nivel máximo"}
                </Text>
              </View>
            </Card>

            {/* Cómo se acuña el crédito: tasa y base, los dos números que explican el saldo. */}
            <View className="flex-row gap-2.5">
              <Card className="flex-1 gap-1 px-3.5 py-3.5">
                <Text
                  numberOfLines={1}
                  className="text-[24px] font-bold leading-none tracking-tighter tabular-nums text-foreground"
                >
                  {s ? `${Math.round(s.grantRate * 100)}%` : "—"}
                </Text>
                <View className="flex-row items-center gap-1">
                  <TrendingUp size={13} color={colors.mutedForeground} />
                  <Text variant="label" muted numberOfLines={1} className="flex-1">
                    de tu comisión
                  </Text>
                </View>
              </Card>

              <Card className="flex-1 gap-1 px-3.5 py-3.5">
                <Text
                  numberOfLines={1}
                  className="text-[24px] font-bold leading-none tracking-tighter tabular-nums text-foreground"
                >
                  {s?.completedLast90d ?? 0}
                </Text>
                <View className="flex-row items-center gap-1">
                  <History size={13} color={colors.mutedForeground} />
                  <Text variant="label" muted numberOfLines={1} className="flex-1">
                    turnos en 90 días
                  </Text>
                </View>
              </Card>
            </View>

            {s?.eligibleToAccrue === false ? (
              <Card className="gap-2.5 border-warning/40 bg-warning/5 p-4">
                <View className="flex-row items-center gap-2">
                  <Info size={16} color={colors.warningForeground} />
                  <Text variant="heading" className="flex-1 text-warning-foreground">
                    {Number(s.rentalCreditBalance) > 0
                      ? "Tu acumulación está pausada"
                      : "Todavía no estás acumulando"}
                  </Text>
                </View>
                <Text variant="label" muted>
                  {Number(s.rentalCreditBalance) > 0
                    ? "Podés usar el saldo que ya tenés, pero no vas a sumar créditos nuevos hasta cumplir con:"
                    : "Para empezar a acumular créditos necesitás cumplir con:"}
                </Text>
                {REQUIREMENTS.map((req) => (
                  <View key={req} className="flex-row items-center gap-2">
                    <View className="size-1.5 rounded-full bg-warning" />
                    <Text variant="label" className="flex-1 font-medium">
                      {req}
                    </Text>
                  </View>
                ))}
              </Card>
            ) : (
              <Card className="flex-row items-start gap-2.5 p-4">
                <Info size={16} color={colors.primary} style={{ marginTop: 2 }} />
                <Text variant="label" muted className="flex-1">
                  El crédito no cambia tu comisión: se acumula aparte y se descuenta cuando alquilás
                  un espacio.
                </Text>
              </Card>
            )}
          </>
        )}

        <Section
          title="Movimientos"
          action={
            !ledgerQuery.isLoading && (ledgerQuery.data ?? []).length > 0 ? (
              <Badge tone="neutral">{`${(ledgerQuery.data ?? []).length}`}</Badge>
            ) : null
          }
        >
          {ledgerQuery.isLoading ? (
            <CardListSkeleton rows={3} />
          ) : (ledgerQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={History}
              title="Todavía no tenés movimientos"
              description="Acá vas a ver cada crédito que ganás y cada vez que lo usás en un alquiler."
            />
          ) : (
            <View className="gap-2.5">
              {(ledgerQuery.data ?? []).map((l) => {
                const positive = Number(l.creditDelta) >= 0;
                return (
                  <Card key={l.id} className="flex-row items-center gap-3 p-4">
                    <View
                      className={
                        positive
                          ? "size-10 items-center justify-center rounded-xl bg-success/15"
                          : "size-10 items-center justify-center rounded-xl bg-muted"
                      }
                    >
                      {positive ? (
                        <ArrowDownLeft size={18} color={colors.successForeground} />
                      ) : (
                        <ArrowUpRight size={18} color={colors.mutedForeground} />
                      )}
                    </View>

                    <View className="min-w-0 flex-1">
                      <Text variant="body" numberOfLines={1} className="font-medium">
                        {REASON_LABEL[l.reason] ?? l.reason}
                      </Text>
                      <Text variant="label" muted numberOfLines={1}>
                        {formatDate(l.createdAt)}
                        {" · saldo "}
                        {formatMoney(l.balanceAfter)}
                      </Text>
                    </View>

                    <Text
                      variant="body"
                      className={
                        positive
                          ? "font-bold tabular-nums text-success"
                          : "font-bold tabular-nums text-destructive"
                      }
                    >
                      {positive ? "+" : ""}
                      {formatMoney(l.creditDelta)}
                    </Text>
                  </Card>
                );
              })}
            </View>
          )}
        </Section>
      </ScreenScroll>
    </Screen>
  );
}

/** Misma geometría que el panel real, para que la pantalla no salte al llegar los datos. */
function HeroSkeleton() {
  return (
    <View className="gap-6">
      <View className="gap-4 rounded-2xl border border-border bg-card p-5">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-3 w-28" />
          </View>
          <Skeleton className="size-12 rounded-2xl" />
        </View>
        <Skeleton className="h-7 w-full rounded-full" />
        <Skeleton className="h-2 w-full rounded-full" />
      </View>
      <View className="flex-row gap-2.5">
        <Skeleton className="h-[70px] flex-1 rounded-2xl" />
        <Skeleton className="h-[70px] flex-1 rounded-2xl" />
      </View>
    </View>
  );
}
