import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import {
  BadgePercent,
  CalendarRange,
  Copy,
  Plus,
  Ticket,
  Trash2,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { PromotionFormSheet } from "@/components/professional/promotion-form-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { StatusBadge, promoPeriod, promoPeriodMeta } from "@/components/shared/status-badge";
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

  const all = query.data ?? [];
  // Una promo que arranca la semana que viene y una que se terminó en marzo no son lo mismo:
  // sin agrupar, la lista es un montón de tarjetas iguales que hay que leer una por una.
  const live = all.filter((p) => promoPeriod(p) === "ACTIVE");
  const upcoming = all.filter((p) => promoPeriod(p) === "SCHEDULED");
  const past = all.filter((p) => ["ENDED", "PAUSED"].includes(promoPeriod(p)));
  const uses = all.reduce((acc, p) => acc + (p._count?.appointments ?? 0), 0);

  return (
    <Screen>
      <ScreenHeader
        title="Promociones"
        description="Descuentos que vos financiás para atraer clientes."
        back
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
            description="Un código de descuento es la forma más rápida de llenar horarios flojos."
            action={
              <Button variant="outline" onPress={() => setCreating(true)}>
                Crear la primera
              </Button>
            }
          />
        ) : (
          <>
            {/* Resumen arriba: cuántas están corriendo y cuánto se usaron, sin contar tarjetas. */}
            <View className="flex-row gap-2.5">
              <Stat value={String(live.length)} label="en curso" icon={BadgePercent} />
              <Stat value={String(upcoming.length)} label="programadas" icon={CalendarRange} />
              <Stat value={formatNumber(uses)} label="usos" icon={Users} />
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

/**
 * Tarjeta de promoción.
 *
 * El descuento va en una pastilla a la izquierda y no como una línea más de texto: es el
 * dato que se busca al barrer la lista con el ojo. El código es tocable para copiarlo —
 * mismo gesto que el link público del inicio, porque el trabajo real es mandárselo a alguien.
 */
function PromoCard({ promo, onRemove }: { promo: Promotion; onRemove: () => void }) {
  const period = promoPeriod(promo);
  const dimmed = period === "ENDED" || period === "PAUSED";
  const used = promo._count?.appointments ?? 0;
  const amount =
    promo.discountType === "PERCENTAGE"
      ? `${Number(promo.discountValue)}%`
      : `$${formatNumber(Number(promo.discountValue))}`;

  async function copyCode() {
    await Clipboard.setStringAsync(promo.promoCode);
    toast.success("Código copiado", "Ya lo podés compartir con tus clientes.");
  }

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
            {amount}
          </Text>
          <Text
            className={
              dimmed
                ? "mt-0.5 text-[10px] font-bold tracking-widest text-muted-foreground"
                : "mt-0.5 text-[10px] font-bold tracking-widest text-accent-foreground"
            }
          >
            OFF
          </Text>
        </View>

        <View className="min-w-0 flex-1 gap-1">
          <Text variant="heading" numberOfLines={2}>
            {promo.title}
          </Text>
          <Pressable
            onPress={() => void copyCode()}
            accessibilityRole="button"
            accessibilityLabel={`Copiar el código ${promo.promoCode}`}
            hitSlop={6}
            className="min-h-8 flex-row items-center gap-1.5 self-start rounded-lg bg-muted px-2 py-1"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
          >
            <Ticket size={13} color={colors.mutedForeground} />
            <Text variant="label" className="font-semibold tracking-widest">
              {promo.promoCode}
            </Text>
            <Copy size={12} color={colors.mutedForeground} />
          </Pressable>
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
          {used} {used === 1 ? "uso" : "usos"}
        </Text>
      </View>

      {/* Con cupo, cuánto queda importa más que cuánto se usó: la barra lo dice sin leer números. */}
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
