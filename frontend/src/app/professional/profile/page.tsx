"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, ExternalLink, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { OnboardProfessional } from "@/components/professional/onboard-professional";
import { ServiceFormDialog } from "@/components/professional/service-form-dialog";
import { WorkingHoursEditor } from "@/components/professional/working-hours-editor";
import { EmptyState } from "@/components/shared/empty-state";
import { FormField } from "@/components/shared/form-field";
import { ListSkeleton, PageSpinner, Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { catalogApi } from "@/lib/api/catalog";
import { professionalsApi } from "@/lib/api/professionals";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney } from "@/lib/format";
import { validationStatusMeta } from "@/lib/status-meta";
import { StatusBadge } from "@/components/shared/status-badge";

const schema = z.object({
  slug: z
    .string()
    .trim()
    .min(3, "Mínimo 3 caracteres")
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones"),
  bio: z.string().max(1000).optional().or(z.literal("")),
  serviceRadiusKm: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

export default function ProfessionalProfilePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["professional", "me"],
    queryFn: () => professionalsApi.myProfile(),
    retry: false,
  });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });
  const servicesQuery = useQuery({
    queryKey: ["professional", "services"],
    queryFn: () => professionalsApi.myServices(),
    enabled: !!profileQuery.data,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (profileQuery.data) {
      reset({
        slug: profileQuery.data.publicSlug,
        bio: profileQuery.data.bio ?? "",
        serviceRadiusKm: profileQuery.data.serviceRadiusKm ? String(profileQuery.data.serviceRadiusKm) : "",
      });
    }
  }, [profileQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: (values: FormValues) =>
      professionalsApi.updateProfile({
        slug: values.slug,
        bio: values.bio || undefined,
        serviceRadiusKm: values.serviceRadiusKm ? Number(values.serviceRadiusKm) : undefined,
      }),
    onSuccess: () => {
      toast.success("Perfil actualizado");
      queryClient.invalidateQueries({ queryKey: ["professional", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los cambios.")),
  });

  const categoryToggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      active ? professionalsApi.removeCategory(id) : professionalsApi.setCategory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["professional", "me"] }),
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const deactivateService = useMutation({
    mutationFn: (id: string) => professionalsApi.deleteService(id),
    onSuccess: () => {
      toast.success("Servicio dado de baja");
      queryClient.invalidateQueries({ queryKey: ["professional", "services"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (profileQuery.isLoading) return <PageSpinner />;
  if (profileQuery.isError || !profileQuery.data) return <OnboardProfessional />;

  const profile = profileQuery.data;
  const activeCategoryIds = new Set((profile.categories ?? []).map((c) => c.category.id));
  const slugPreview = watch("slug") || profile.publicSlug;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.03em]">Mi perfil público</h1>
          <p className="mt-0.5 text-[14px] text-muted-foreground">Así te ven los clientes en FlexWi.</p>
        </div>
        <Button variant="outline" className="rounded-xl" render={<Link href={`/pro/${profile.publicSlug}`} />} nativeButton={false}>
          <ExternalLink className="size-4" /> Ver mi perfil
        </Button>
      </div>

      {/* Identidad (viene de la cuenta, no se edita acá) */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Nombre público
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-lg font-semibold">
                {user ? `${user.firstName} ${user.lastName}` : "—"}
                {profile.isVerified ? <BadgeCheck className="size-4 text-primary" /> : null}
              </p>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Se toma de tu cuenta. Para cambiarlo, editá tus datos personales.
              </p>
            </div>
            <StatusBadge map={validationStatusMeta} status={profile.validationStatus} />
          </div>
        </CardContent>
      </Card>

      {/* Datos editables */}
      <Card>
        <CardContent>
          <h2 className="mb-4 font-semibold">Información pública</h2>
          <form onSubmit={handleSubmit((v) => updateMutation.mutate(v))} className="space-y-4" noValidate>
            <FormField
              label="Tu link público"
              htmlFor="slug"
              error={errors.slug?.message}
              hint={`flexwi.com/pro/${slugPreview}`}
            >
              <Input id="slug" placeholder="pablo-profesional" {...register("slug")} />
            </FormField>
            <FormField
              label="Bio"
              htmlFor="bio"
              error={errors.bio?.message}
              hint="Contá tu experiencia y en qué te especializás."
            >
              <Textarea id="bio" rows={4} {...register("bio")} />
            </FormField>
            <FormField
              label="Radio de servicio (km)"
              htmlFor="serviceRadiusKm"
              error={errors.serviceRadiusKm?.message}
              hint="Hasta qué distancia estás dispuesto a moverte para atender."
            >
              <Input id="serviceRadiusKm" type="number" min={1} max={500} {...register("serviceRadiusKm")} />
            </FormField>
            <Button type="submit" className="rounded-xl" disabled={isSubmitting || updateMutation.isPending}>
              {updateMutation.isPending ? <Spinner /> : null}
              Guardar cambios
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Categorías */}
      <Card>
        <CardContent>
          <h2 className="font-semibold">Categorías</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Ayudan a que te encuentren por rubro.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(categoriesQuery.data ?? []).map((c) => {
              const active = activeCategoryIds.has(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={categoryToggle.isPending}
                  onClick={() => categoryToggle.mutate({ id: c.id, active })}
                  className={
                    active
                      ? "rounded-full border border-foreground bg-foreground px-3.5 py-1.5 text-[13px] font-medium text-background"
                      : "rounded-full border border-border bg-card px-3.5 py-1.5 text-[13px] font-medium hover:bg-muted"
                  }
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Horario de atención: sin esto nadie puede reservarte */}
      <Card>
        <CardContent>
          <div className="mb-3">
            <h2 className="font-semibold">Horarios de atención</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Los días y horas en que tomás turnos. Es lo que ve el cliente al reservar.
            </p>
          </div>
          <WorkingHoursEditor />
        </CardContent>
      </Card>

      {/* Servicios */}
      <Card>
        <CardContent>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Servicios</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">Lo que el cliente puede reservar.</p>
            </div>
            <ServiceFormDialog categories={categoriesQuery.data ?? []} />
          </div>

          {servicesQuery.isLoading ? (
            <ListSkeleton count={2} />
          ) : !servicesQuery.data || servicesQuery.data.length === 0 ? (
            <EmptyState
              icon={Plus}
              title="Todavía no cargaste servicios"
              description="Sin servicios los clientes no pueden reservarte."
              className="border-none py-8"
            />
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {servicesQuery.data.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 bg-card px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate text-[14px] font-medium">
                      {s.name}
                      {s.isPopular ? <Badge className="rounded-full text-[10px]">Popular</Badge> : null}
                      {!s.isActive ? (
                        <Badge variant="secondary" className="rounded-full text-[10px]">
                          Inactivo
                        </Badge>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                      {s.durationMin} min · {formatMoney(s.price)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <ServiceFormDialog service={s} categories={categoriesQuery.data ?? []} />
                    {s.isActive ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Dar de baja ${s.name}`}
                        disabled={deactivateService.isPending}
                        onClick={() => deactivateService.mutate(s.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
