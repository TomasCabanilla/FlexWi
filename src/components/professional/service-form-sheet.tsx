import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import type { Category, ProfessionalService } from "@/lib/api/types";

const MONEY_RE = /^\d{1,8}(\.\d{1,2})?$/;

/** Alta y edición de un servicio del profesional (lo que el cliente elige al reservar). */
export function ServiceFormSheet({
  open,
  onClose,
  service,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  service?: ProfessionalService;
  categories: Category[];
}) {
  const queryClient = useQueryClient();
  const isEdit = !!service;

  const [name, setName] = useState(service?.name ?? "");
  const [durationMin, setDurationMin] = useState(String(service?.durationMin ?? 45));
  const [price, setPrice] = useState(service?.price ?? "");
  const [categoryId, setCategoryId] = useState<string | undefined>(
    service?.categoryId ?? undefined,
  );
  const [isPopular, setIsPopular] = useState(service?.isPopular ?? false);

  const duration = Number(durationMin);
  const priceOk = MONEY_RE.test(price.trim());
  const canSubmit = name.trim().length > 0 && Number.isFinite(duration) && duration > 0 && priceOk;

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        durationMin: duration,
        price: price.trim(),
        categoryId: categoryId || undefined,
        isPopular,
      };
      return isEdit
        ? professionalsApi.updateService(service.id, payload)
        : professionalsApi.createService(payload);
    },
    onSuccess: () => {
      toast.success(isEdit ? "Servicio actualizado" : "Servicio creado");
      void queryClient.invalidateQueries({ queryKey: ["professional", "services"] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isEdit ? "Editar servicio" : "Nuevo servicio"}
      description="Así lo van a ver tus clientes en tu perfil."
      footer={
        <Button
          size="lg"
          loading={mutation.isPending}
          disabled={!canSubmit}
          onPress={() => mutation.mutate()}
        >
          {isEdit ? "Guardar cambios" : "Crear servicio"}
        </Button>
      }
    >
      <View className="gap-4 pt-1">
        <Field label="Nombre">
          <Input value={name} onChangeText={setName} placeholder="Ej: Corte clásico" />
        </Field>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Duración (min)">
              <Input value={durationMin} onChangeText={setDurationMin} keyboardType="number-pad" />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="Precio (ARS)" error={price && !priceOk ? "Ej: 3500.00" : undefined}>
              <Input
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                placeholder="3500.00"
              />
            </Field>
          </View>
        </View>

        {categories.length > 0 ? (
          <Field label="Rubro (opcional)">
            <Select
              value={categoryId}
              onChange={setCategoryId}
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              placeholder="Elegí un rubro"
            />
          </Field>
        ) : null}

        <Checkbox
          checked={isPopular}
          onChange={setIsPopular}
          label="Marcar como popular"
          hint="Se destaca primero en tu perfil."
        />
      </View>
    </Sheet>
  );
}
