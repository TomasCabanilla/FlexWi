import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { promotionsApi } from "@/lib/api/promotions";
import { venuesApi } from "@/lib/api/venues";
import { addDays, startOfDay } from "@/lib/datetime";
import type { RentalPromoEligibility, RentalPromoType } from "@/lib/api/types";

const PROMO_TYPES: { value: RentalPromoType; label: string; hint: string }[] = [
  { value: "PCT_OFF", label: "% de descuento", hint: "Ej: 20 = 20% menos sobre el alquiler" },
  { value: "FIXED_OFF", label: "Monto fijo", hint: "Ej: 500 = $500 menos" },
  { value: "FIRST_HOUR_FREE", label: "1ª hora gratis", hint: "No usa el valor" },
  {
    value: "FIRST_N_HOURS_FREE",
    label: "Primeras N horas gratis",
    hint: "Ej: 2 = las 2 primeras horas",
  },
];

const ELIGIBILITY: { value: RentalPromoEligibility; label: string; hint: string }[] = [
  { value: "ALL_PROS", label: "Todos", hint: "Cualquier profesional puede usarla" },
  { value: "VERIFIED_ONLY", label: "Solo verificados", hint: "Filtra por perfil validado" },
  { value: "MIN_RATING", label: "Con rating mínimo", hint: "Pedís una calificación mínima" },
  { value: "NEW_TO_VENUE", label: "Nuevos en tu local", hint: "Los que nunca alquilaron acá" },
];

/**
 * Promoción de alquiler del dueño: el descuento lo financia él, no la plataforma.
 *
 * Se puede acotar a un local o incluso a un espacio puntual — que es el caso real: el
 * sillón del fondo que nunca se alquila, no todo el local.
 */
export function RentalPromoFormSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [promoType, setPromoType] = useState<RentalPromoType>("PCT_OFF");
  const [value, setValue] = useState("");
  const [eligibility, setEligibility] = useState<RentalPromoEligibility>("ALL_PROS");
  const [minRating, setMinRating] = useState("4.5");
  const [venueId, setVenueId] = useState<string | undefined>();
  const [startsAt, setStartsAt] = useState<Date>(() => startOfDay(new Date()));
  const [endsAt, setEndsAt] = useState<Date>(() => addDays(startOfDay(new Date()), 30));
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [oncePerPro, setOncePerPro] = useState(true);

  const venuesQuery = useQuery({
    queryKey: ["venues", "mine"],
    queryFn: () => venuesApi.listMine(),
    enabled: open,
  });

  const create = useMutation({
    mutationFn: () => {
      const end = new Date(endsAt);
      end.setHours(23, 59, 0, 0);
      return promotionsApi.createRental({
        title: title.trim(),
        promoType,
        // FIRST_HOUR_FREE no usa valor, pero el backend igual espera el campo.
        value: promoType === "FIRST_HOUR_FREE" ? "1" : value.trim(),
        eligibility,
        minRating: eligibility === "MIN_RATING" ? minRating.trim() : undefined,
        venueId,
        startsAt: startOfDay(startsAt).toISOString(),
        endsAt: end.toISOString(),
        maxRedemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
        oncePerPro,
      });
    },
    onSuccess: () => {
      toast.success("Promoción creada");
      void queryClient.invalidateQueries({ queryKey: ["promotions", "rental", "mine"] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear la promoción.")),
  });

  const needsValue = promoType !== "FIRST_HOUR_FREE";
  const valueOk = !needsValue || /^\d{1,8}(\.\d{1,2})?$/.test(value.trim());
  const canSubmit = title.trim().length > 0 && valueOk && endsAt > startsAt;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nueva promoción de alquiler"
      description="El descuento lo absorbés vos para llenar horarios flojos."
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
          <Input
            value={title}
            onChangeText={setTitle}
            placeholder="Ej: Primera hora gratis para nuevos"
          />
        </Field>

        <Field label="Tipo de beneficio">
          <Select
            value={promoType}
            onChange={setPromoType}
            options={PROMO_TYPES}
            title="¿Qué le das al profesional?"
          />
        </Field>

        {needsValue ? (
          <Field
            label={
              promoType === "PCT_OFF"
                ? "Porcentaje (%)"
                : promoType === "FIXED_OFF"
                  ? "Monto (ARS)"
                  : "Horas"
            }
            error={value && !valueOk ? "Ingresá un número válido" : undefined}
          >
            <Input
              value={value}
              onChangeText={setValue}
              keyboardType="decimal-pad"
              placeholder={
                promoType === "PCT_OFF" ? "20" : promoType === "FIXED_OFF" ? "500.00" : "2"
              }
            />
          </Field>
        ) : null}

        <Field label="¿Quién puede usarla?">
          <Select
            value={eligibility}
            onChange={setEligibility}
            options={ELIGIBILITY}
            title="Elegibilidad"
          />
        </Field>

        {eligibility === "MIN_RATING" ? (
          <Field label="Rating mínimo">
            <Input
              value={minRating}
              onChangeText={setMinRating}
              keyboardType="decimal-pad"
              placeholder="4.5"
            />
          </Field>
        ) : null}

        <Field label="Local (opcional)">
          <Select
            value={venueId}
            onChange={setVenueId}
            options={(venuesQuery.data ?? []).map((v) => ({ value: v.id, label: v.name }))}
            placeholder="Todos mis locales"
            title="¿En qué local aplica?"
          />
        </Field>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Desde">
              <DateField value={startsAt} onChange={setStartsAt} title="Inicio" />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="Hasta" error={endsAt <= startsAt ? "Tiene que ser posterior" : undefined}>
              <DateField value={endsAt} onChange={setEndsAt} minDate={startsAt} title="Fin" />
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

        <Checkbox
          checked={oncePerPro}
          onChange={setOncePerPro}
          label="Una sola vez por profesional"
          hint="Evita que el mismo profesional la use todos los días."
        />

        <Text variant="label" muted>
          Podés acotarla después a un espacio puntual desde el detalle del local.
        </Text>
      </View>
    </Sheet>
  );
}
