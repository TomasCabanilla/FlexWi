import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { promotionsApi } from "@/lib/api/promotions";
import { addDays, startOfDay } from "@/lib/datetime";
import type { DiscountType } from "@/lib/api/types";

const CODE_RE = /^[A-Za-z0-9_-]{3,40}$/;

/**
 * Alta de promoción de servicio.
 *
 * A diferencia de la web, las fechas se eligen por día y no por instante: una promo que
 * "arranca el martes" no necesita minutos. Se normaliza a 00:00 del día de inicio y 23:59
 * del de fin, que es lo que la gente espera cuando dice "hasta el 30".
 */
export function PromotionFormSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("PERCENTAGE");
  const [discountValue, setDiscountValue] = useState("");
  const [startsAt, setStartsAt] = useState<Date>(() => startOfDay(new Date()));
  const [endsAt, setEndsAt] = useState<Date>(() => addDays(startOfDay(new Date()), 30));
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [serviceIds, setServiceIds] = useState<Set<string>>(new Set());

  const servicesQuery = useQuery({
    queryKey: ["professional", "services"],
    queryFn: () => professionalsApi.myServices(),
    enabled: open,
  });

  const create = useMutation({
    mutationFn: () => {
      const end = new Date(endsAt);
      end.setHours(23, 59, 0, 0);
      return promotionsApi.create({
        title: title.trim(),
        promoCode: promoCode.trim().toUpperCase(),
        discountType,
        discountValue: discountValue.trim(),
        startsAt: startOfDay(startsAt).toISOString(),
        endsAt: end.toISOString(),
        maxRedemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
        serviceIds: serviceIds.size > 0 ? Array.from(serviceIds) : undefined,
      });
    },
    onSuccess: () => {
      toast.success("Promoción creada");
      void queryClient.invalidateQueries({ queryKey: ["promotions", "mine"] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear la promoción.")),
  });

  function toggleService(id: string) {
    setServiceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const codeOk = CODE_RE.test(promoCode.trim());
  const valueOk = /^\d{1,8}(\.\d{1,2})?$/.test(discountValue.trim());
  const datesOk = endsAt > startsAt;
  const canSubmit = title.trim().length > 0 && codeOk && valueOk && datesOk;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nueva promoción"
      description="El descuento lo absorbés vos, no la plataforma."
      footer={
        <Button
          size="lg"
          loading={create.isPending}
          disabled={!canSubmit}
          onPress={() => create.mutate()}
        >
          Crear promoción
        </Button>
      }
    >
      <View className="gap-4 pt-1">
        <Field label="Título">
          <Input value={title} onChangeText={setTitle} placeholder="Ej: 20% para nuevos clientes" />
        </Field>

        <Field
          label="Código"
          error={promoCode && !codeOk ? "3 a 40 caracteres: letras, números, guiones" : undefined}
        >
          <Input
            value={promoCode}
            onChangeText={(v) => setPromoCode(v.toUpperCase())}
            placeholder="BIENVENIDA20"
            autoCapitalize="characters"
            autoCorrect={false}
          />
        </Field>

        <View className="gap-1.5">
          <Text variant="label" className="font-medium">
            Tipo de descuento
          </Text>
          <Segmented
            value={discountType}
            onChange={setDiscountType}
            options={[
              { value: "PERCENTAGE", label: "Porcentaje" },
              { value: "FIXED", label: "Monto fijo" },
            ]}
          />
        </View>

        <Field label={discountType === "PERCENTAGE" ? "Porcentaje (%)" : "Monto (ARS)"}>
          <Input
            value={discountValue}
            onChangeText={setDiscountValue}
            keyboardType="decimal-pad"
            placeholder={discountType === "PERCENTAGE" ? "10.00" : "500.00"}
          />
        </Field>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Desde">
              <DateField value={startsAt} onChange={setStartsAt} title="Inicio de la promoción" />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="Hasta" error={!datesOk ? "Tiene que ser posterior" : undefined}>
              <DateField
                value={endsAt}
                onChange={setEndsAt}
                minDate={startsAt}
                title="Fin de la promoción"
              />
            </Field>
          </View>
        </View>

        <Field label="Tope de usos (opcional)">
          <Input
            value={maxRedemptions}
            onChangeText={setMaxRedemptions}
            keyboardType="number-pad"
            placeholder="Sin tope"
          />
        </Field>

        {(servicesQuery.data ?? []).length > 0 ? (
          <View className="gap-1.5">
            <Text variant="label" className="font-medium">
              Servicios
            </Text>
            <Text variant="label" muted>
              Si no marcás ninguno, la promo vale para todos.
            </Text>
            <View className="gap-1 rounded-xl border border-border p-2">
              {(servicesQuery.data ?? []).map((s) => (
                <Checkbox
                  key={s.id}
                  checked={serviceIds.has(s.id)}
                  onChange={() => toggleService(s.id)}
                  label={s.name}
                />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
