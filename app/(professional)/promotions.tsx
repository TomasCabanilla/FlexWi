import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Plus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { PromotionFormSheet } from "@/components/professional/promotion-form-sheet";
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
import type { Promotion } from "@/lib/api/types";

export default function ProfessionalPromotions() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["promotions", "mine"], queryFn: () => promotionsApi.mine() });

  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<Promotion | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => promotionsApi.remove(id),
    onSuccess: () => {
      toast.success("Promoción eliminada");
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: ["promotions", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No se pudo eliminar (¿ya tiene canjes?).")),
  });

  return (
    <Screen>
      <ScreenHeader
        title="Promociones"
        description="Descuentos que vos financiás para atraer clientes."
        back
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
            description="Un código de descuento es la forma más rápida de llenar horarios flojos."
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
                <View className="min-w-0 flex-1">
                  <Text variant="heading" numberOfLines={1}>
                    {p.title}
                  </Text>
                  <Text variant="label" muted className="tracking-widest">
                    {p.promoCode}
                  </Text>
                </View>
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

              <Text variant="title" className="text-primary">
                {p.discountType === "PERCENTAGE"
                  ? `${Number(p.discountValue)}%`
                  : `$${Number(p.discountValue)}`}{" "}
                OFF
              </Text>

              <View className="flex-row flex-wrap items-center gap-2">
                <Text variant="label" muted>
                  {formatDate(p.startsAt)} → {formatDate(p.endsAt)}
                </Text>
                {p.maxRedemptions ? (
                  <Badge tone="neutral">{`máx. ${p.maxRedemptions}`}</Badge>
                ) : null}
                {p._count ? <Badge tone="info">{`${p._count.appointments} usos`}</Badge> : null}
              </View>
            </Card>
          ))
        )}
      </ScreenScroll>

      <PromotionFormSheet open={creating} onClose={() => setCreating(false)} />

      <ConfirmSheet
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
        loading={remove.isPending}
        title={`¿Eliminar "${removing?.title ?? ""}"?`}
        description="El código deja de funcionar. Los turnos que ya lo usaron no se tocan."
        confirmLabel="Eliminar"
        destructive
      />
    </Screen>
  );
}
