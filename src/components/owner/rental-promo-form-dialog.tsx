"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { promotionsApi } from "@/lib/api/promotions";
import { venuesApi } from "@/lib/api/venues";

const schema = z.object({
  title: z.string().trim().min(1, "Requerido").max(120),
  promoType: z.enum(["PCT_OFF", "FIXED_OFF", "FIRST_HOUR_FREE", "FIRST_N_HOURS_FREE"]),
  value: z.string().min(1, "Requerido"),
  eligibility: z.enum(["ALL_PROS", "VERIFIED_ONLY", "MIN_RATING", "NEW_TO_VENUE"]),
  venueId: z.string().optional(),
  startsAt: z.string().min(1, "Requerido"),
  endsAt: z.string().min(1, "Requerido"),
  maxRedemptions: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

const promoTypeLabels: Record<string, string> = {
  PCT_OFF: "% de descuento",
  FIXED_OFF: "Monto fijo",
  FIRST_HOUR_FREE: "1ª hora gratis",
  FIRST_N_HOURS_FREE: "Primeras N horas gratis",
};

const eligibilityLabels: Record<string, string> = {
  ALL_PROS: "Todos los profesionales",
  VERIFIED_ONLY: "Solo verificados",
  MIN_RATING: "Rating mínimo",
  NEW_TO_VENUE: "Nuevos en el local",
};

function toLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function RentalPromoFormDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();

  const venuesQuery = useQuery({ queryKey: ["venues", "mine"], queryFn: () => venuesApi.listMine(), enabled: open });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      promoType: "PCT_OFF",
      eligibility: "ALL_PROS",
      startsAt: toLocalValue(new Date()),
      endsAt: toLocalValue(new Date(Date.now() + 30 * 24 * 60 * 60_000)),
    },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      promotionsApi.createRental({
        title: values.title,
        promoType: values.promoType,
        value: values.value,
        eligibility: values.eligibility,
        venueId: values.venueId || undefined,
        startsAt: new Date(values.startsAt).toISOString(),
        endsAt: new Date(values.endsAt).toISOString(),
        maxRedemptions: values.maxRedemptions ? Number(values.maxRedemptions) : undefined,
      }),
    onSuccess: () => {
      toast.success("Promoción creada");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["promotions", "rental", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear la promoción.")),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ size: "sm" })}>
        <Plus className="size-4" /> Nueva promoción
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva promoción de alquiler</DialogTitle>
          <DialogDescription>La financiás vos: baja lo que paga el profesional por el bloque.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
          <FormField label="Título" htmlFor="title" error={errors.title?.message}>
            <Input id="title" placeholder="Ej: Primera hora gratis" {...register("title")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Tipo" htmlFor="promoType">
              <Select value={watch("promoType")} onValueChange={(v) => setValue("promoType", v as FormValues["promoType"])}>
                <SelectTrigger id="promoType" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(promoTypeLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Valor" htmlFor="value" error={errors.value?.message}>
              <Input id="value" placeholder="10.00" {...register("value")} />
            </FormField>
          </div>
          <FormField label="Elegibilidad" htmlFor="eligibility">
            <Select value={watch("eligibility")} onValueChange={(v) => setValue("eligibility", v as FormValues["eligibility"])}>
              <SelectTrigger id="eligibility" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(eligibilityLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Local (opcional, vacío = todos)" htmlFor="venueId">
            <Select value={watch("venueId")} onValueChange={(v) => setValue("venueId", v ?? undefined)}>
              <SelectTrigger id="venueId" className="w-full">
                <SelectValue placeholder="Todos mis locales" />
              </SelectTrigger>
              <SelectContent>
                {(venuesQuery.data ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Desde" htmlFor="startsAt" error={errors.startsAt?.message}>
              <Input id="startsAt" type="datetime-local" {...register("startsAt")} />
            </FormField>
            <FormField label="Hasta" htmlFor="endsAt" error={errors.endsAt?.message}>
              <Input id="endsAt" type="datetime-local" {...register("endsAt")} />
            </FormField>
          </div>
          <FormField label="Tope de usos (opcional)" htmlFor="maxRedemptions" error={errors.maxRedemptions?.message}>
            <Input id="maxRedemptions" type="number" min={1} {...register("maxRedemptions")} />
          </FormField>
          <DialogFooter>
            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              Crear
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
