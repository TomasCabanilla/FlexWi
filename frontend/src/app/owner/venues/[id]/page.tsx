"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ImageOff, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { use, useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SpaceFormDialog } from "@/components/owner/space-form-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FormField } from "@/components/shared/form-field";
import { ListSkeleton, PageSpinner, Spinner } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { apiErrorMessage } from "@/lib/api/client";
import { venuesApi } from "@/lib/api/venues";
import { formatMoney } from "@/lib/format";
import { spaceStatusMeta, spaceTypeLabels, venueStatusMeta } from "@/lib/status-meta";

const schema = z.object({
  name: z.string().trim().min(1, "Requerido").max(120),
  description: z.string().trim().max(1000).optional(),
  address: z.string().trim().min(1, "Requerido").max(200),
  city: z.string().trim().min(1, "Requerido").max(80),
});
type FormValues = z.infer<typeof schema>;

export default function VenueDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();

  const venueQuery = useQuery({ queryKey: ["venue", id], queryFn: () => venuesApi.getOne(id) });
  const spacesQuery = useQuery({ queryKey: ["venue", id, "spaces"], queryFn: () => venuesApi.listSpaces(id) });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (venueQuery.data) {
      reset({
        name: venueQuery.data.name,
        description: venueQuery.data.description ?? "",
        address: venueQuery.data.address,
        city: venueQuery.data.city,
      });
    }
  }, [venueQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: (values: FormValues) => venuesApi.update(id, values),
    onSuccess: () => {
      toast.success("Local actualizado");
      queryClient.invalidateQueries({ queryKey: ["venue", id] });
      queryClient.invalidateQueries({ queryKey: ["venues", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const statusMutation = useMutation({
    mutationFn: (status: "ACTIVE" | "INACTIVE") => venuesApi.setStatus(id, status),
    onSuccess: () => {
      toast.success("Estado actualizado");
      queryClient.invalidateQueries({ queryKey: ["venue", id] });
      queryClient.invalidateQueries({ queryKey: ["venues", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (venueQuery.isLoading) return <PageSpinner />;
  if (venueQuery.isError || !venueQuery.data) {
    return <p className="text-sm text-muted-foreground">No encontramos este local.</p>;
  }

  const venue = venueQuery.data;
  const spaces = spacesQuery.data ?? [];
  // Un espacio sin horario nunca aparece en la búsqueda: el dueño tiene que enterarse acá.
  const withoutSchedule = spaces.filter((s) => s._count.availability === 0);

  return (
    <div className="space-y-5">
      <Link
        href="/owner/venues"
        className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Mis locales
      </Link>

      <PageHeader
        title={venue.name}
        description={`${venue.address}, ${venue.city}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge map={venueStatusMeta} status={venue.status} />
            <Button
              variant="outline"
              size="sm"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate(venue.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")}
            >
              {statusMutation.isPending ? <Spinner /> : null}
              {venue.status === "ACTIVE" ? "Desactivar" : "Activar"}
            </Button>
          </div>
        }
      />

      {withoutSchedule.length > 0 ? (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning/5 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning-foreground" />
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">
              {withoutSchedule.length === 1
                ? "Un espacio no tiene horarios"
                : `${withoutSchedule.length} espacios no tienen horarios`}
            </p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Sin horario no aparecen en la búsqueda de los profesionales:{" "}
              {withoutSchedule.map((s) => s.name).join(", ")}.
            </p>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Datos del local</h2>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((v) => updateMutation.mutate(v))} className="space-y-4" noValidate>
            <FormField label="Nombre" htmlFor="name" error={errors.name?.message}>
              <Input id="name" {...register("name")} />
            </FormField>
            <FormField label="Descripción" htmlFor="description" error={errors.description?.message}>
              <Textarea
                id="description"
                rows={3}
                placeholder="Contá cómo es el lugar: luz natural, barrio tranquilo, cerca del centro…"
                {...register("description")}
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Dirección" htmlFor="address" error={errors.address?.message}>
                <Input id="address" {...register("address")} />
              </FormField>
              <FormField label="Ciudad" htmlFor="city" error={errors.city?.message}>
                <Input id="city" {...register("city")} />
              </FormField>
            </div>
            <Button type="submit" disabled={isSubmitting || updateMutation.isPending}>
              {updateMutation.isPending ? <Spinner /> : null}
              Guardar cambios
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <h2 className="font-semibold">Espacios</h2>
          <SpaceFormDialog venueId={id} />
        </CardHeader>
        <CardContent>
          {spacesQuery.isLoading ? (
            <ListSkeleton count={3} />
          ) : spaces.length === 0 ? (
            <EmptyState
              icon={LayoutGrid}
              title="Todavía no cargaste espacios en este local"
              className="border-none py-8"
            />
          ) : (
            <div className="space-y-2">
              {spaces.map((s) => {
                const cover = s.photos.find((p) => p.isPrimary) ?? s.photos[0];
                return (
                  <Link
                    key={s.id}
                    href={`/owner/venues/${id}/spaces/${s.id}`}
                    className="interactive flex items-center gap-3 rounded-xl border border-border p-2.5"
                  >
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cover.url}
                        alt=""
                        className="size-14 shrink-0 rounded-lg object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <ImageOff className="size-4" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[14px] font-semibold">{s.name}</span>
                        <StatusBadge map={spaceStatusMeta} status={s.status} />
                      </span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {spaceTypeLabels[s.spaceType]} · {formatMoney(s.basePriceHour)}/h
                        {s._count.availability === 0 ? " · sin horarios" : ""}
                      </span>
                      {s.categories.length > 0 ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {s.categories.map((c) => (
                            <span
                              key={c.category.id}
                              className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground"
                            >
                              {c.category.name}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
