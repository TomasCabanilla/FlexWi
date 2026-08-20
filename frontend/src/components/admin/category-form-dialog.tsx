"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { catalogApi } from "@/lib/api/catalog";
import type { Category } from "@/lib/api/types";

const schema = z.object({
  name: z.string().trim().min(1, "Requerido").max(60),
  iconUrl: z.string().url("URL inválida").optional().or(z.literal("")),
  colorHex: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Ej: #3366FF")
    .optional()
    .or(z.literal("")),
});
type FormValues = z.infer<typeof schema>;

export function CategoryFormDialog({ category }: { category?: Category }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const isEdit = !!category;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: category
      ? { name: category.name, iconUrl: category.iconUrl ?? "", colorHex: category.colorHex ?? "" }
      : {},
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = { name: values.name, iconUrl: values.iconUrl || undefined, colorHex: values.colorHex || undefined };
      return isEdit ? catalogApi.update(category.id, payload) : catalogApi.create(payload);
    },
    onSuccess: () => {
      toast.success(isEdit ? "Categoría actualizada" : "Categoría creada");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["categories"] });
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
          <Plus className="size-4" /> Nueva categoría
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar categoría" : "Nueva categoría"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
          <FormField label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input id="name" placeholder="Ej: Peluquería" {...register("name")} />
          </FormField>
          <FormField label="Ícono (URL, opcional)" htmlFor="iconUrl" error={errors.iconUrl?.message}>
            <Input id="iconUrl" placeholder="https://…" {...register("iconUrl")} />
          </FormField>
          <FormField label="Color (opcional)" htmlFor="colorHex" error={errors.colorHex?.message}>
            <Input id="colorHex" placeholder="#3366FF" {...register("colorHex")} />
          </FormField>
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
