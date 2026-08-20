"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { use, useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ExceptionsList } from "@/components/owner/exceptions-list";
import { SpacePhotosManager } from "@/components/owner/space-photos-manager";
import { SpaceTagsEditor } from "@/components/owner/space-tags-editor";
import { WeeklyAvailabilityEditor } from "@/components/owner/weekly-availability-editor";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { PageSpinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { venuesApi, spacesApi } from "@/lib/api/venues";
import { moneyStringSchema } from "@/lib/validation";
import { spaceTypeLabels } from "@/lib/status-meta";
import type { SpaceType } from "@/lib/api/types";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  spaceType: z.enum(["CHAIR", "ROOM", "DESK", "STATION", "OTHER"]),
  capacity: z.string().optional(),
  basePriceHour: moneyStringSchema,
  autoApprove: z.boolean().optional(),
});
type FormValues = z.infer<typeof schema>;

export default function SpaceDetailPage({ params }: { params: Promise<{ id: string; spaceId: string }> }) {
  const { id: venueId, spaceId } = use(params);
  const queryClient = useQueryClient();

  const spacesQuery = useQuery({ queryKey: ["venue", venueId, "spaces"], queryFn: () => venuesApi.listSpaces(venueId) });
  const space = spacesQuery.data?.find((s) => s.id === spaceId);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (space) {
      reset({
        name: space.name,
        spaceType: space.spaceType,
        capacity: String(space.capacity),
        basePriceHour: space.basePriceHour,
        autoApprove: space.autoApprove,
      });
    }
  }, [space, reset]);

  const updateMutation = useMutation({
    mutationFn: (values: FormValues) =>
      spacesApi.update(spaceId, {
        name: values.name,
        spaceType: values.spaceType as SpaceType,
        capacity: values.capacity ? Number(values.capacity) : undefined,
        basePriceHour: values.basePriceHour,
        autoApprove: values.autoApprove,
      }),
    onSuccess: () => {
      toast.success("Espacio actualizado");
      queryClient.invalidateQueries({ queryKey: ["venue", venueId, "spaces"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (spacesQuery.isLoading) return <PageSpinner />;
  if (!space) return <p className="text-sm text-muted-foreground">No encontramos este espacio.</p>;

  return (
    <div className="space-y-6">
      <Link href={`/owner/venues/${venueId}`} className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <ArrowLeft className="size-4" /> Volver al local
      </Link>

      <PageHeader title={space.name} description={spaceTypeLabels[space.spaceType]} />

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Datos del espacio</h2>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((v) => updateMutation.mutate(v))} className="space-y-4" noValidate>
            <FormField label="Nombre" htmlFor="name" error={errors.name?.message}>
              <Input id="name" {...register("name")} />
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
                <Input id="basePriceHour" {...register("basePriceHour")} />
              </FormField>
            </div>
            <FormField label="Capacidad" htmlFor="capacity" error={errors.capacity?.message}>
              <Input id="capacity" type="number" min={1} max={50} {...register("capacity")} />
            </FormField>
            <div className="flex items-center gap-2">
              <Switch checked={watch("autoApprove")} onCheckedChange={(v) => setValue("autoApprove", !!v)} />
              <span className="text-sm">Reserva instantánea</span>
            </div>
            <Button type="submit" disabled={isSubmitting || updateMutation.isPending}>
              Guardar cambios
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Rubros y características</h2>
          <p className="text-sm text-muted-foreground">
            Define quién ve este espacio al filtrar y qué se encuentra al llegar.
          </p>
        </CardHeader>
        <CardContent>
          <SpaceTagsEditor space={space} venueId={venueId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Fotos del espacio</h2>
          <p className="text-sm text-muted-foreground">
            Es lo primero que mira el profesional al buscar dónde alquilar.
          </p>
        </CardHeader>
        <CardContent>
          <SpacePhotosManager spaceId={spaceId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Disponibilidad semanal</h2>
          <p className="text-sm text-muted-foreground">Horarios en los que este espacio se puede reservar.</p>
        </CardHeader>
        <CardContent>
          <WeeklyAvailabilityEditor spaceId={spaceId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Excepciones</h2>
          <p className="text-sm text-muted-foreground">Fechas puntuales que rompen el horario habitual.</p>
        </CardHeader>
        <CardContent>
          <ExceptionsList spaceId={spaceId} />
        </CardContent>
      </Card>
    </div>
  );
}
