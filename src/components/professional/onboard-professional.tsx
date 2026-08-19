"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LocateFixed, Sparkles } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/form-field";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";

const schema = z.object({
  displayName: z.string().trim().min(1, "Requerido").max(80),
  slug: z
    .string()
    .trim()
    .min(1, "Requerido")
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones"),
  bio: z.string().max(1000).optional().or(z.literal("")),
  baseLatitude: z.string().optional(),
  baseLongitude: z.string().optional(),
  serviceRadiusKm: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

export function OnboardProfessional() {
  const queryClient = useQueryClient();
  const [locating, setLocating] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      professionalsApi.createProfile({
        displayName: values.displayName,
        slug: values.slug,
        bio: values.bio || undefined,
        baseLatitude: values.baseLatitude ? Number(values.baseLatitude) : undefined,
        baseLongitude: values.baseLongitude ? Number(values.baseLongitude) : undefined,
        serviceRadiusKm: values.serviceRadiusKm ? Number(values.serviceRadiusKm) : undefined,
      }),
    onSuccess: () => {
      toast.success("¡Perfil creado! Ahora cargá tus servicios.");
      queryClient.invalidateQueries({ queryKey: ["professional", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear tu perfil.")),
  });

  function useMyLocation() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue("baseLatitude", pos.coords.latitude.toFixed(6));
        setValue("baseLongitude", pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => setLocating(false),
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="size-6" />
          </div>
          <CardTitle>Creá tu perfil profesional</CardTitle>
          <CardDescription>Esto es lo que van a ver tus clientes en tu link público.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4" noValidate>
            <FormField label="Nombre público" htmlFor="displayName" error={errors.displayName?.message}>
              <Input id="displayName" placeholder="Ej: Juan Pérez" {...register("displayName")} />
            </FormField>
            <FormField
              label="Usuario (para tu link)"
              htmlFor="slug"
              error={errors.slug?.message}
              hint={`flexwi.com/pro/${watch("slug") || "tu-usuario"}`}
            >
              <Input id="slug" placeholder="juan-perez" {...register("slug")} />
            </FormField>
            <FormField label="Bio (opcional)" htmlFor="bio" error={errors.bio?.message}>
              <Textarea id="bio" rows={3} placeholder="Contá tu experiencia…" {...register("bio")} />
            </FormField>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Ubicación base (opcional)</p>
                <Button type="button" variant="ghost" size="sm" onClick={useMyLocation} disabled={locating}>
                  {locating ? <Spinner /> : <LocateFixed className="size-3.5" />}
                  Usar mi ubicación
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Latitud" {...register("baseLatitude")} />
                <Input placeholder="Longitud" {...register("baseLongitude")} />
              </div>
            </div>
            <FormField
              label="Radio de servicio en km (opcional)"
              htmlFor="serviceRadiusKm"
              error={errors.serviceRadiusKm?.message}
            >
              <Input id="serviceRadiusKm" type="number" min={1} max={500} {...register("serviceRadiusKm")} />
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
