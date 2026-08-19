import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { normalizeMoney } from "@/components/owner/space-editor";
import { spaceTypeLabels } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { venuesApi } from "@/lib/api/venues";
import type { SpaceType } from "@/lib/api/types";

const TYPE_OPTIONS = Object.entries(spaceTypeLabels).map(([value, label]) => ({
  value: value as SpaceType,
  label,
}));

/**
 * Alta rápida de un espacio en un local que ya existe.
 *
 * Deliberadamente mínima: nombre, tipo y precio. Fotos, rubros y horarios se cargan en el
 * detalle del espacio, que es donde el dueño ya está mirando cuando quiere afinarlos.
 */
export function SpaceFormSheet({
  open,
  onClose,
  venueId,
}: {
  open: boolean;
  onClose: () => void;
  venueId: string;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [spaceType, setSpaceType] = useState<SpaceType>("CHAIR");
  const [price, setPrice] = useState("");
  const [capacity, setCapacity] = useState("1");
  const [autoApprove, setAutoApprove] = useState(true);

  const create = useMutation({
    mutationFn: () =>
      venuesApi.createSpace(venueId, {
        name: name.trim(),
        spaceType,
        basePriceHour: normalizeMoney(price),
        capacity: Number(capacity) || 1,
        autoApprove,
      }),
    onSuccess: () => {
      toast.success("Espacio creado", "Cargale horarios para que aparezca en la búsqueda.");
      void queryClient.invalidateQueries({ queryKey: ["venue", venueId, "spaces"] });
      setName("");
      setPrice("");
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear el espacio.")),
  });

  const priceOk = normalizeMoney(price) !== "";
  const canSubmit = name.trim().length > 0 && priceOk;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nuevo espacio"
      description="Después le cargás fotos, rubros y horarios."
      footer={
        <Button
          size="lg"
          loading={create.isPending}
          disabled={!canSubmit}
          onPress={() => create.mutate()}
        >
          Crear espacio
        </Button>
      }
    >
      <View className="gap-4 pt-1">
        <Field label="Nombre">
          <Input value={name} onChangeText={setName} placeholder="Ej: Sillón 2" />
        </Field>

        <Field label="Tipo">
          <Select
            value={spaceType}
            onChange={setSpaceType}
            options={TYPE_OPTIONS}
            title="Tipo de espacio"
          />
        </Field>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field
              label="Precio por hora"
              error={price && !priceOk ? "Ingresá un monto válido" : undefined}
            >
              <Input
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                placeholder="1500"
              />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="Capacidad">
              <Input value={capacity} onChangeText={setCapacity} keyboardType="number-pad" />
            </Field>
          </View>
        </View>

        <View className="rounded-xl border border-border p-3">
          <Switch
            value={autoApprove}
            onChange={setAutoApprove}
            label="Reserva instantánea"
            hint="El profesional reserva sin esperar tu confirmación."
          />
        </View>

        <Text variant="label" muted>
          Sin horarios cargados el espacio no aparece en la búsqueda de los profesionales.
        </Text>
      </View>
    </Sheet>
  );
}
