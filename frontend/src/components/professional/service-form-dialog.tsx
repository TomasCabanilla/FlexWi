"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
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
import { moneyStringSchema } from "@/lib/validation";
import type { Category, ProfessionalService } from "@/lib/api/types";

const schema = z.object({
  name: z.string().trim().min(1, "Requerido").max(120),
  durationMin: z.string().min(1, "Requerido"),
  price: moneyStringSchema,
  categoryId: z.string().optional(),
  isPopular: z.boolean().optional(),
});
type FormValues = z.infer<typeof schema>;

export function ServiceFormDialog({
  service,
  categories,
}: {
  service?: ProfessionalService;
  categories: Category[];
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const isEdit = !!service;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: service
      ? {
          name: service.name,
          durationMin: String(service.durationMin),
          price: service.price,
          categoryId: service.categoryId ?? undefined,
          isPopular: service.isPopular,
        }
      : { isPopular: false },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = {
        name: values.name,
        durationMin: Number(values.durationMin),
        price: values.price,
        categoryId: values.categoryId || undefined,
        isPopular: values.isPopular,
      };
      return isEdit ? professionalsApi.updateService(service.id, payload) : professionalsApi.createService(payload);
    },
    onSuccess: () => {
      toast.success(isEdit ? "Servicio actualizado" : "Servicio creado");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["professional", "services"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? (
        <DialogTrigger className={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Editar">
          <Pencil className="size-3.5" />
        </DialogTrigger>
      ) : (
        <DialogTrigger className={buttonVariants({ size: "sm" })}>
          <Plus className="size-4" /> Nuevo servicio
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar servicio" : "Nuevo servicio"}</DialogTitle>
          <DialogDescription>Así lo van a ver tus clientes en tu perfil.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
          <FormField label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input id="name" placeholder="Ej: Corte clásico" {...register("name")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Duración (min)" htmlFor="durationMin" error={errors.durationMin?.message}>
              <Input id="durationMin" type="number" min={1} max={600} {...register("durationMin")} />
            </FormField>
            <FormField label="Precio (ARS)" htmlFor="price" error={errors.price?.message}>
              <Input id="price" placeholder="3500.00" {...register("price")} />
            </FormField>
          </div>
          {categories.length > 0 ? (
            <FormField label="Categoría (opcional)" htmlFor="categoryId">
              <Select value={watch("categoryId")} onValueChange={(v) => setValue("categoryId", v ?? undefined)}>
                <SelectTrigger id="categoryId" className="w-full">
                  <SelectValue placeholder="Elegí una categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={watch("isPopular")} onCheckedChange={() => setValue("isPopular", !watch("isPopular"))} />
            Marcar como popular
          </label>
          <DialogFooter>
            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              {isEdit ? "Guardar" : "Crear"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
