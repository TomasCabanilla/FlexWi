"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { venuesApi } from "@/lib/api/venues";
import { moneyStringSchema } from "@/lib/validation";
import { spaceTypeLabels } from "@/lib/status-meta";
import type { SpaceType } from "@/lib/api/types";

const schema = z.object({
  name: z.string().trim().min(1, "Requerido").max(120),
  spaceType: z.enum(["CHAIR", "ROOM", "DESK", "STATION", "OTHER"]),
  capacity: z.string().optional(),
  basePriceHour: moneyStringSchema,
  autoApprove: z.boolean().optional(),
});
type FormValues = z.infer<typeof schema>;

export function SpaceFormDialog({ venueId }: { venueId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { spaceType: "CHAIR", autoApprove: true } });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      venuesApi.createSpace(venueId, {
        name: values.name,
        spaceType: values.spaceType as SpaceType,
        capacity: values.capacity ? Number(values.capacity) : undefined,
        basePriceHour: values.basePriceHour,
        autoApprove: values.autoApprove,
      }),
    onSuccess: () => {
      toast.success("Espacio creado");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["venue", venueId, "spaces"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear el espacio.")),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ size: "sm" })}>
        <Plus className="size-4" /> Nuevo espacio
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nuevo espacio</DialogTitle>
          <DialogDescription>Sillón, camilla, consultorio o lo que alquiles.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
          <FormField label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input id="name" placeholder="Ej: Sillón 1" {...register("name")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Tipo" htmlFor="spaceType">
              <Select value={watch("spaceType")} onValueChange={(v) => setValue("spaceType", v as FormValues["spaceType"])}>
                <SelectTrigger id="spaceType" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(spaceTypeLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Precio/hora (ARS)" htmlFor="basePriceHour" error={errors.basePriceHour?.message}>
              <Input id="basePriceHour" placeholder="1500.00" {...register("basePriceHour")} />
            </FormField>
          </div>
          <FormField label="Capacidad (opcional)" htmlFor="capacity" error={errors.capacity?.message}>
            <Input id="capacity" type="number" min={1} max={50} {...register("capacity")} />
          </FormField>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={watch("autoApprove")} onCheckedChange={() => setValue("autoApprove", !watch("autoApprove"))} />
            Reserva instantánea (recomendado)
          </label>
          <DialogFooter>
            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              Crear espacio
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
