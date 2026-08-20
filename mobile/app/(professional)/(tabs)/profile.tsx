import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { BadgeCheck, ExternalLink, LogOut, Pencil, Plus, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { OnboardProfessional } from "@/components/professional/onboard-professional";
import { ServiceFormSheet } from "@/components/professional/service-form-sheet";
import { WorkingHoursEditor } from "@/components/professional/working-hours-editor";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Screen,
  ScreenHeader,
  ScreenLoader,
  ScreenScroll,
  Section,
} from "@/components/shared/screen";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { ConfirmSheet } from "@/components/ui/sheet";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { catalogApi } from "@/lib/api/catalog";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { ProfessionalService } from "@/lib/api/types";

const VALIDATION: Record<string, { label: string; tone: "warning" | "success" | "danger" }> = {
  PENDING: { label: "Pendiente de validación", tone: "warning" },
  VERIFIED: { label: "Verificado", tone: "success" },
  REJECTED: { label: "Rechazado", tone: "danger" },
};

export default function ProfessionalProfile() {
  const { user, logout } = useAuth();
  const router = useRouter();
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

  const [slug, setSlug] = useState("");
  const [bio, setBio] = useState("");
  const [radius, setRadius] = useState("");
  const [serviceSheet, setServiceSheet] = useState<{
    open: boolean;
    service?: ProfessionalService;
  }>({
    open: false,
  });
  const [deactivating, setDeactivating] = useState<ProfessionalService | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    setSlug(p.publicSlug);
    setBio(p.bio ?? "");
    setRadius(p.serviceRadiusKm ? String(p.serviceRadiusKm) : "");
  }, [profileQuery.data]);

  const update = useMutation({
    mutationFn: () =>
      professionalsApi.updateProfile({
        slug: slug.trim(),
        bio: bio.trim() || undefined,
        serviceRadiusKm: radius ? Number(radius) : undefined,
      }),
    onSuccess: () => {
      toast.success("Perfil actualizado");
      void queryClient.invalidateQueries({ queryKey: ["professional", "me"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los cambios.")),
  });

  const toggleCategory = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      active ? professionalsApi.removeCategory(id) : professionalsApi.setCategory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["professional", "me"] }),
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const deactivateService = useMutation({
    mutationFn: (id: string) => professionalsApi.deleteService(id),
    onSuccess: () => {
      toast.success("Servicio dado de baja");
      setDeactivating(null);
      void queryClient.invalidateQueries({ queryKey: ["professional", "services"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <ScreenLoader />
      </Screen>
    );
  }
  if (profileQuery.isError || !profileQuery.data) return <OnboardProfessional />;

  const profile = profileQuery.data;
  const activeCategoryIds = new Set((profile.categories ?? []).map((c) => c.category.id));
  const validation = VALIDATION[profile.validationStatus] ?? VALIDATION.PENDING;
  const slugOk = /^[a-z0-9-]{3,60}$/.test(slug.trim());

  return (
    <Screen>
      <ScreenHeader title="Mi perfil" description="Así te ven los clientes en FlexWi." />

      <ScreenScroll
        refreshing={profileQuery.isFetching && !profileQuery.isLoading}
        onRefresh={() => void profileQuery.refetch()}
      >
        {/* Identidad: viene de la cuenta y no se edita acá. */}
        <Card className="gap-3 p-4">
          <View className="flex-row items-start justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text variant="caption">Nombre público</Text>
              <View className="flex-row items-center gap-1.5">
                <Text variant="title" numberOfLines={1} className="shrink">
                  {user ? `${user.firstName} ${user.lastName}` : "—"}
                </Text>
                {profile.isVerified ? <BadgeCheck size={18} color={colors.primary} /> : null}
              </View>
              <Text variant="label" muted className="mt-0.5">
                Se toma de tu cuenta. Para cambiarlo, editá tus datos personales.
              </Text>
            </View>
            <Badge tone={validation.tone}>{validation.label}</Badge>
          </View>

          <Button
            variant="outline"
            onPress={() => router.push(`/pro/${profile.publicSlug}` as never)}
          >
            <ExternalLink size={15} color={colors.foreground} />
            <Text variant="label" className="font-semibold">
              Ver mi perfil público
            </Text>
          </Button>
        </Card>

        <Section title="Información pública">
          <Card className="gap-4 p-4">
            <Field
              label="Tu link público"
              error={slug && !slugOk ? "Minúsculas, números y guiones" : undefined}
            >
              <Input
                value={slug}
                onChangeText={(v) => setSlug(v.toLowerCase())}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="pablo-profesional"
              />
              <Text variant="label" muted className="mt-1">
                flexwi.com/pro/{slug || profile.publicSlug}
              </Text>
            </Field>

            <Field label="Bio">
              <Textarea
                value={bio}
                onChangeText={setBio}
                maxLength={1000}
                placeholder="Contá tu experiencia y en qué te especializás."
              />
            </Field>

            <Field label="Radio de servicio (km)">
              <Input
                value={radius}
                onChangeText={setRadius}
                keyboardType="number-pad"
                placeholder="15"
              />
              <Text variant="label" muted className="mt-1">
                Hasta qué distancia estás dispuesto a moverte para atender.
              </Text>
            </Field>

            <Button loading={update.isPending} disabled={!slugOk} onPress={() => update.mutate()}>
              Guardar cambios
            </Button>
          </Card>
        </Section>

        <Section title="Rubros">
          <Card className="gap-2.5 p-4">
            <Text variant="label" muted>
              Ayudan a que te encuentren por rubro y filtran los locales que te ofrecemos.
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {(categoriesQuery.data ?? []).map((c) => {
                const active = activeCategoryIds.has(c.id);
                return (
                  <Pressable
                    key={c.id}
                    disabled={toggleCategory.isPending}
                    onPress={() => toggleCategory.mutate({ id: c.id, active })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    className={cn(
                      "h-9 justify-center rounded-full border px-3.5",
                      active ? "border-foreground bg-foreground" : "border-border bg-card",
                    )}
                  >
                    <Text
                      variant="label"
                      className={cn("font-medium", active && "text-background")}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </Section>

        {/* Horario: sin esto nadie puede reservarte. */}
        <Section title="Horarios de atención">
          <Card className="gap-3 p-4">
            <Text variant="label" muted>
              Los días y horas en que tomás turnos. Es lo que ve el cliente al reservar.
            </Text>
            <WorkingHoursEditor />
          </Card>
        </Section>

        <Section
          title="Servicios"
          action={
            <Button size="sm" onPress={() => setServiceSheet({ open: true })}>
              <Plus size={15} color={colors.primaryForeground} />
              <Text variant="label" className="font-semibold text-primary-foreground">
                Nuevo
              </Text>
            </Button>
          }
        >
          {servicesQuery.isLoading ? (
            <CardListSkeleton rows={2} />
          ) : (servicesQuery.data ?? []).length === 0 ? (
            <EmptyState
              title="Todavía no cargaste servicios"
              description="Sin servicios los clientes no pueden reservarte."
              action={
                <Button variant="outline" onPress={() => setServiceSheet({ open: true })}>
                  Cargar el primero
                </Button>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              {(servicesQuery.data ?? []).map((s, i) => (
                <View
                  key={s.id}
                  className={cn(
                    "flex-row items-center gap-2 p-3.5",
                    i > 0 && "border-t border-border",
                  )}
                >
                  <View className="min-w-0 flex-1">
                    <View className="flex-row flex-wrap items-center gap-1.5">
                      <Text variant="body" numberOfLines={1} className="shrink font-medium">
                        {s.name}
                      </Text>
                      {s.isPopular ? <Badge tone="info">Popular</Badge> : null}
                      {!s.isActive ? <Badge tone="neutral">Inactivo</Badge> : null}
                    </View>
                    <Text variant="label" muted className="mt-0.5">
                      {s.durationMin} min · {formatMoney(s.price)}
                    </Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setServiceSheet({ open: true, service: s })}
                    hitSlop={6}
                    accessibilityLabel={`Editar ${s.name}`}
                    className="size-10 items-center justify-center rounded-full"
                  >
                    <Pencil size={16} color={colors.mutedForeground} />
                  </Pressable>
                  {s.isActive ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setDeactivating(s)}
                      hitSlop={6}
                      accessibilityLabel={`Dar de baja ${s.name}`}
                      className="size-10 items-center justify-center rounded-full"
                    >
                      <Trash2 size={16} color={colors.destructive} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </Card>
          )}
        </Section>

        <Button variant="outline" onPress={() => setConfirmLogout(true)}>
          <LogOut size={16} color={colors.foreground} />
          <Text variant="label" className="font-semibold">
            Cerrar sesión
          </Text>
        </Button>
      </ScreenScroll>

      {serviceSheet.open ? (
        <ServiceFormSheet
          open
          onClose={() => setServiceSheet({ open: false })}
          service={serviceSheet.service}
          categories={categoriesQuery.data ?? []}
        />
      ) : null}

      <ConfirmSheet
        open={!!deactivating}
        onClose={() => setDeactivating(null)}
        onConfirm={() => deactivating && deactivateService.mutate(deactivating.id)}
        loading={deactivateService.isPending}
        title={`¿Dar de baja "${deactivating?.name ?? ""}"?`}
        description="Deja de ofrecerse a los clientes. Los turnos ya reservados no se tocan."
        confirmLabel="Dar de baja"
        destructive
      />

      <ConfirmSheet
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={() => {
          void logout().then(() => router.replace("/login"));
        }}
        title="¿Cerrar sesión?"
        description="Vas a tener que volver a entrar con tu email y contraseña."
        confirmLabel="Cerrar sesión"
        destructive
      />
    </Screen>
  );
}
