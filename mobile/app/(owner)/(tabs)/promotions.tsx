import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, CalendarRange, Plus, Trash2, Users } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { RentalPromoFormSheet } from "@/components/owner/rental-promo-form-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { StatusBadge, promoPeriod, promoPeriodMeta } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ConfirmSheet } from "@/components/ui/sheet";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { promotionsApi } from "@/lib/api/promotions";
import { formatDate, formatNumber } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { SpaceRentalPromo } from "@/lib/api/types";

const ELIGIBILITY_LABELS: Record<string, string> = {
  ALL_PROS: "Todos",
  VERIFIED_ONLY: "Solo verificados",
  MIN_RATING: "Con rating mínimo",
  NEW_TO_VENUE: "Nuevos en tu local",
};

/**
 * El beneficio en dos renglones, para que entre en la pastilla del costado: arriba el
 * número, abajo qué es. "30" + "% OFF" se lee de un vistazo; "PCT_OFF · 30" no.
 */
function promoAmount(p: SpaceRentalPromo): { top: string; bottom: string } {
  const value = Number(p.value);
  if (p.promoType === "PCT_OFF") return { top: `${value}%`, bottom: "OFF" };
  if (p.promoType === "FIXED_OFF") return { top: `$${formatNumber(value)}`, bottom: "OFF" };
  if (p.promoType === "FIRST_HOUR_FREE") return { top: "1 h", bottom: "GRATIS" };
  if (p.promoType === "FIRST_N_HOURS_FREE") return { top: `${value} h`, bottom: "GRATIS" };
  return { top: String(value), bottom: "" };
}

export default function OwnerPromotions() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["promotions", "rental", "mine"],
    queryFn: () => promotionsApi.myRental(),
  });

  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<SpaceRentalPromo | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => promotionsApi.removeRental(id),
    onSuccess: () => {
      toast.success("Promoción eliminada");
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: ["promotions", "rental", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No se pudo eliminar (¿ya tiene canjes?).")),
  });

  const all = query.data ?? [];
  const live = all.filter((p) => promoPeriod(p) === "ACTIVE");
  const upcoming = all.filter((p) => promoPeriod(p) === "SCHEDULED");
  const past = all.filter((p) => ["ENDED", "PAUSED"].includes(promoPeriod(p)));
  const uses = all.reduce((acc, p) => acc + (p._count?.redemptions ?? 0), 0);

  return (
    <Screen>
      <ScreenHeader
        title="Promos de alquiler"
        description="Descuentos que financiás para atraer profesionales."
        right={
          <Button size="sm" onPress={() => setCreating(true)}>
            <Plus size={15} color={colors.primaryForeground} />
            <Text variant="label" className="font-semibold text-primary-foreground">
              Nueva
            </Text>
          </Button>
        }
      />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
        contentClassName="gap-6"
      >
        {query.isLoading ? (
          <CardListSkeleton rows={3} />
        ) : all.length === 0 ? (
          <EmptyState
            icon={BadgePercent}
            title="Todavía no creaste promociones"
            description="Una promo es la forma más rápida de llenar los horarios que quedan vacíos."
            action={
              <Button variant="outline" onPress={() => setCreating(true)}>
                Crear la primera
              </Button>
            }
          />
        ) : (
          <>
            <View className="flex-row gap-2.5">
              <Stat value={String(live.length)} label="en curso" icon={BadgePercent} />
              <Stat value={String(upcoming.length)} label="programadas" icon={CalendarRange} />
              <Stat value={formatNumber(uses)} label="canjes" icon={Users} />
            </View>

            {live.length > 0 ? (
              <Section title="En curso">
                <View className="gap-2.5">
                  {live.map((p) => (
                    <PromoCard key={p.id} promo={p} onRemove={() => setRemoving(p)} />
                  ))}
                </View>
              </Section>
            ) : null}

            {upcoming.length > 0 ? (
              <Section title="Programadas">
                <View className="gap-2.5">
                  {upcoming.map((p) => (
                    <PromoCard key={p.id} promo={p} onRemove={() => setRemoving(p)} />
                  ))}
                </View>
              </Section>
            ) : null}

            {past.length > 0 ? (
              <Section title="Terminadas">
                <View className="gap-2.5">
                  {past.map((p) => (
                    <PromoCard key={p.id} promo={p} onRemove={() => setRemoving(p)} />
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        )}
      </ScreenScroll>

      <RentalPromoFormSheet open={creating} onClose={() => setCreating(false)} />

      <ConfirmSheet
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
        loading={remove.isPending}
        title={`¿Eliminar "${removing?.title ?? ""}"?`}
        description="Deja de aplicarse a las reservas nuevas. Las que ya la usaron no se tocan."
        confirmLabel="Eliminar"
        destructive
      />
    </Screen>
  );
}

type IconType = React.ComponentType<{ size?: number; color?: string }>;

/** Métrica del encabezado: el número manda, el ícono acompaña la etiqueta. Igual que en el inicio. */
function Stat({ value, label, icon: Icon }: { value: string; label: string; icon: IconType }) {
  return (
    <Card className="flex-1 gap-1 px-3 py-3.5">
      <Text
        numberOfLines={1}
        className="text-[24px] font-bold leading-none tracking-tighter tabular-nums text-foreground"
      >
        {value}
      </Text>
      <View className="flex-row items-center gap-1">
        <Icon size={13} color={colors.mutedForeground} />
        <Text variant="label" muted numberOfLines={1} className="flex-1">
          {label}
        </Text>
      </View>
    </Card>
  );
}

/** Misma tarjeta que la del profesional: mismo problema, misma forma. Acá el beneficio es en horas o en pesos. */
function PromoCard({ promo, onRemove }: { promo: SpaceRentalPromo; onRemove: () => void }) {
  const period = promoPeriod(promo);
  const dimmed = period === "ENDED" || period === "PAUSED";
  const used = promo._count?.redemptions ?? 0;
  const amount = promoAmount(promo);

  return (
    <Card className="gap-3 p-4">
      <View className="flex-row items-start gap-3">
        <View
          className={
            dimmed
              ? "min-w-[64px] items-center justify-center rounded-2xl bg-muted px-2 py-2.5"
              : "min-w-[64px] items-center justify-center rounded-2xl bg-accent px-2 py-2.5"
          }
        >
          <Text
            numberOfLines={1}
            className={
              dimmed
                ? "text-[20px] font-bold leading-none tracking-tighter text-muted-foreground"
                : "text-[20px] font-bold leading-none tracking-tighter text-accent-foreground"
            }
          >
            {amount.top}
          </Text>
          {amount.bottom ? (
            <Text
              className={
                dimmed
                  ? "mt-0.5 text-[10px] font-bold tracking-widest text-muted-foreground"
                  : "mt-0.5 text-[10px] font-bold tracking-widest text-accent-foreground"
              }
            >
              {amount.bottom}
            </Text>
          ) : null}
        </View>

        <View className="min-w-0 flex-1 gap-1.5">
          <Text variant="heading" numberOfLines={2}>
            {promo.title}
          </Text>
          <Badge tone="neutral">{ELIGIBILITY_LABELS[promo.eligibility] ?? promo.eligibility}</Badge>
        </View>

        <View className="items-end gap-2">
          <StatusBadge map={promoPeriodMeta} value={period} />
          <Pressable
            accessibilityRole="button"
            onPress={onRemove}
            hitSlop={8}
            accessibilityLabel={`Eliminar ${promo.title}`}
            className="size-9 items-center justify-center rounded-full"
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}
          >
            <Trash2 size={16} color={colors.destructive} />
          </Pressable>
        </View>
      </View>

      <View className="flex-row items-center gap-1.5">
        <CalendarRange size={13} color={colors.mutedForeground} />
        <Text variant="label" muted numberOfLines={1} className="flex-1">
          {formatDate(promo.startsAt)} → {formatDate(promo.endsAt)}
        </Text>
        <Text variant="label" muted>
          {used} {used === 1 ? "canje" : "canjes"}
        </Text>
      </View>

      {promo.maxRedemptions ? (
        <View className="gap-1.5">
          <Progress value={used / promo.maxRedemptions} />
          <Text variant="label" muted>
            {used} de {promo.maxRedemptions} canjes usados
          </Text>
        </View>
      ) : null}
    </Card>
  );
}
