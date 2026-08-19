import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Plus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { RentalPromoFormSheet } from "@/components/owner/rental-promo-form-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenScroll } from "@/components/shared/screen";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSheet } from "@/components/ui/sheet";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { promotionsApi } from "@/lib/api/promotions";
import { formatDate } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { SpaceRentalPromo } from "@/lib/api/types";

const PROMO_TYPE_LABELS: Record<string, string> = {
  PCT_OFF: "% de descuento",
  FIXED_OFF: "Monto fijo",
  FIRST_HOUR_FREE: "1ª hora gratis",
  FIRST_N_HOURS_FREE: "Primeras horas gratis",
};

const ELIGIBILITY_LABELS: Record<string, string> = {
  ALL_PROS: "Todos",
  VERIFIED_ONLY: "Solo verificados",
  MIN_RATING: "Con rating mínimo",
  NEW_TO_VENUE: "Nuevos en tu local",
};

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

  return (
    <Screen>
      <ScreenHeader
        title="Promos de alquiler"
        description="Descuentos que financiás para atraer profesionales."
        right={
          <Button size="sm" onPress={() => setCreating(true)}>
            <Plus size={15} color="#FFFFFF" />
            <Text variant="label" className="font-semibold text-primary-foreground">
              Nueva
            </Text>
          </Button>
        }
      />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
      >
        {query.isLoading ? (
          <CardListSkeleton rows={3} />
        ) : (query.data ?? []).length === 0 ? (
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
          (query.data ?? []).map((p) => (
            <Card key={p.id} className="gap-2 p-4">
              <View className="flex-row items-start justify-between gap-2">
                <Text variant="heading" numberOfLines={2} className="flex-1">
                  {p.title}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setRemoving(p)}
                  hitSlop={8}
                  accessibilityLabel={`Eliminar ${p.title}`}
                  className="size-10 items-center justify-center rounded-full"
                >
                  <Trash2 size={16} color={colors.destructive} />
                </Pressable>
              </View>

              <Text variant="body" className="font-semibold text-primary">
                {PROMO_TYPE_LABELS[p.promoType] ?? p.promoType}
                {p.promoType === "FIRST_HOUR_FREE" ? "" : ` · ${Number(p.value)}`}
              </Text>

              <View className="flex-row flex-wrap items-center gap-2">
                <Text variant="label" muted>
                  {formatDate(p.startsAt)} → {formatDate(p.endsAt)}
                </Text>
                <Badge tone="neutral">{ELIGIBILITY_LABELS[p.eligibility] ?? p.eligibility}</Badge>
                {!p.isActive ? <Badge tone="warning">Inactiva</Badge> : null}
                {p._count ? <Badge tone="info">{`${p._count.redemptions} usos`}</Badge> : null}
              </View>
            </Card>
          ))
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
