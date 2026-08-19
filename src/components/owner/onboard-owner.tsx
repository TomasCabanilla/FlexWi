"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { ownersApi } from "@/lib/api/venues";

const schema = z.object({
  businessName: z.string().trim().min(1, "Requerido").max(120),
  cuit: z
    .string()
    .trim()
    .regex(/^\d{11}$/, "11 dígitos, sin guiones")
    .optional()
    .or(z.literal("")),
});
type FormValues = z.infer<typeof schema>;

export function OnboardOwner() {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    mutationFn: (values: FormValues) => ownersApi.createProfile({ businessName: values.businessName, cuit: values.cuit || undefined }),
    onSuccess: () => {
      toast.success("¡Perfil de dueño creado!");
      queryClient.invalidateQueries({ queryKey: ["owner", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear tu perfil.")),
  });

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Building2 className="size-6" />
          </div>
          <CardTitle>Registrá tu negocio</CardTitle>
          <CardDescription>Antes de publicar locales, contanos sobre tu negocio.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
            <FormField label="Nombre del negocio" htmlFor="businessName" error={errors.businessName?.message}>
              <Input id="businessName" placeholder="Ej: Estudio Bienestar" {...register("businessName")} />
            </FormField>
            <FormField label="CUIT (opcional)" htmlFor="cuit" error={errors.cuit?.message}>
              <Input id="cuit" placeholder="20123456789" {...register("cuit")} />
            </FormField>
            <Button type="submit" className="w-full" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              Crear perfil
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
