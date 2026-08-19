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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { gamificationApi } from "@/lib/api/gamification";
import type { Reward, RewardType } from "@/lib/api/types";

const schema = z.object({
  name: z.string().trim().min(1, "Requerido").max(80),
  pointsCost: z.string().min(1, "Requerido"),
  rewardType: z.enum(["DISCOUNT_PCT", "DISCOUNT_FIXED", "FREE_SERVICE"]),
  discountPct: z.string().optional(),
  value: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

const typeLabels: Record<RewardType, string> = {
  DISCOUNT_PCT: "% de descuento",
  DISCOUNT_FIXED: "Descuento fijo",
  FREE_SERVICE: "Servicio gratis",
};

export function RewardFormDialog({ reward }: { reward?: Reward }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const isEdit = !!reward;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: reward
      ? {
          name: reward.name,
          pointsCost: String(reward.pointsCost),
          rewardType: reward.rewardType,
          discountPct: reward.discountPct ?? undefined,
          value: reward.value ?? undefined,
        }
      : { rewardType: "DISCOUNT_FIXED" },
  });

  const rewardType = watch("rewardType");

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = {
        name: values.name,
        pointsCost: Number(values.pointsCost),
        rewardType: values.rewardType,
        discountPct: values.discountPct ? Number(values.discountPct) : undefined,
        value: values.value ? Number(values.value) : undefined,
      };
      return isEdit ? gamificationApi.adminUpdateReward(reward.id, payload) : gamificationApi.adminCreateReward(payload);
    },
    onSuccess: () => {
      toast.success(isEdit ? "Recompensa actualizada" : "Recompensa creada");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["admin", "rewards"] });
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
          <Plus className="size-4" /> Nueva recompensa
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar recompensa" : "Nueva recompensa"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
          <FormField label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input id="name" placeholder="Ej: 15% en tu próximo turno" {...register("name")} />
          </FormField>
          <FormField label="Costo en puntos" htmlFor="pointsCost" error={errors.pointsCost?.message}>
            <Input id="pointsCost" type="number" min={1} {...register("pointsCost")} />
          </FormField>
          <FormField label="Tipo" htmlFor="rewardType">
            <Select value={rewardType} onValueChange={(v) => setValue("rewardType", v as FormValues["rewardType"])}>
              <SelectTrigger id="rewardType" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(typeLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {rewardType === "DISCOUNT_PCT" ? (
            <FormField label="% de descuento" htmlFor="discountPct" error={errors.discountPct?.message}>
              <Input id="discountPct" type="number" min={0} max={100} {...register("discountPct")} />
            </FormField>
          ) : (
            <FormField label="Valor (ARS)" htmlFor="value" error={errors.value?.message}>
              <Input id="value" type="number" min={0} {...register("value")} />
            </FormField>
          )}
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
