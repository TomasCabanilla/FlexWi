"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { professionalsApi } from "@/lib/api/professionals";
import { promotionsApi } from "@/lib/api/promotions";

const schema = z.object({
  title: z.string().trim().min(1, "Requerido").max(120),
  promoCode: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, "Solo letras, números, guiones"),
  discountType: z.enum(["PERCENTAGE", "FIXED"]),
  discountValue: z.string().min(1, "Requerido"),
  startsAt: z.string().min(1, "Requerido"),
  endsAt: z.string().min(1, "Requerido"),
  maxRedemptions: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

function toLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PromotionFormDialog() {
  const [open, setOpen] = useState(false);
  const [serviceIds, setServiceIds] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();

  const servicesQuery = useQuery({
    queryKey: ["professional", "services"],
    queryFn: () => professionalsApi.myServices(),
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      discountType: "PERCENTAGE",
      startsAt: toLocalValue(new Date()),
      endsAt: toLocalValue(new Date(Date.now() + 30 * 24 * 60 * 60_000)),
    },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      promotionsApi.create({
        title: values.title,
        promoCode: values.promoCode.toUpperCase(),
        discountType: values.discountType,
        discountValue: values.discountValue,
        startsAt: new Date(values.startsAt).toISOString(),
        endsAt: new Date(values.endsAt).toISOString(),
        maxRedemptions: values.maxRedemptions ? Number(values.maxRedemptions) : undefined,
        serviceIds: serviceIds.size > 0 ? Array.from(serviceIds) : undefined,
      }),
    onSuccess: () => {
      toast.success("Promoción creada");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["promotions", "mine"] });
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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ size: "sm" })}>
        <Plus className="size-4" /> Nueva promoción
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva promoción de servicio</DialogTitle>
          <DialogDescription>El descuento lo absorbés vos, no la plataforma.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
          <FormField label="Título" htmlFor="title" error={errors.title?.message}>
            <Input id="title" placeholder="Ej: 20% para nuevos clientes" {...register("title")} />
          </FormField>
          <FormField label="Código" htmlFor="promoCode" error={errors.promoCode?.message}>
            <Input id="promoCode" placeholder="BIENVENIDA20" {...register("promoCode")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Tipo" htmlFor="discountType">
              <Select value={watch("discountType")} onValueChange={(v) => setValue("discountType", v as "PERCENTAGE" | "FIXED")}>
                <SelectTrigger id="discountType" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENTAGE">Porcentaje</SelectItem>
                  <SelectItem value="FIXED">Monto fijo</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Valor" htmlFor="discountValue" error={errors.discountValue?.message}>
              <Input id="discountValue" placeholder={watch("discountType") === "PERCENTAGE" ? "10.00" : "500.00"} {...register("discountValue")} />
            </FormField>
          </div>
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
          {servicesQuery.data && servicesQuery.data.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Servicios (vacío = todos)</p>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                {servicesQuery.data.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted">
                    <Checkbox checked={serviceIds.has(s.id)} onCheckedChange={() => toggleService(s.id)} />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>
          ) : null}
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
