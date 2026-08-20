import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ArrowLeft, Building2, CalendarClock, Check, LayoutGrid, Plus } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Flexi } from "@/components/brand/flexi";
import { LocationPicker, type LatLng } from "@/components/map/location-picker";
import {
  SpaceEditor,
  emptySpace,
  normalizeMoney,
  type SpaceDraft,
} from "@/components/owner/space-editor";
import {
  ScheduleEditor,
  defaultSchedule,
  describeSchedule,
  openSlots,
} from "@/components/shared/schedule-editor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { catalogApi } from "@/lib/api/catalog";
import { apiErrorMessage } from "@/lib/api/client";
import { venuesApi, type WeeklySlotInput } from "@/lib/api/venues";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const STEPS = [
  { title: "El local", hint: "Dónde queda y cómo es", icon: Building2 },
  { title: "Qué alquilás", hint: "Espacios, precio y fotos", icon: LayoutGrid },
  { title: "Horarios", hint: "Cuándo está disponible", icon: CalendarClock },
] as const;

/**
 * Alta guiada de local: tres pasos y UNA sola llamada al backend al final.
 *
 * Antes había que crear el local, salir, entrar al detalle, crear cada espacio, salir otra
 * vez para las fotos y una más para los horarios. Acá se completa todo de corrido y
 * `POST /venues/full` lo inserta en una transacción: o entra el local entero, o no entra
 * nada — nunca queda un local a medio cargar.
 */
export default function NewVenue() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Córdoba");
  const [point, setPoint] = useState<LatLng | null>(null);

  const [spaces, setSpaces] = useState<SpaceDraft[]>([emptySpace()]);
  const [schedule, setSchedule] = useState<WeeklySlotInput[]>(defaultSchedule());

  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  const create = useMutation({
    mutationFn: () =>
      venuesApi.createFull({
        name: name.trim(),
        description: description.trim() || undefined,
        address: address.trim(),
        city: city.trim(),
        lat: (point as LatLng).lat,
        lng: (point as LatLng).lng,
        // El horario se define una vez y se aplica a todos los espacios: es el caso real de
        // un local (abre y cierra entero). Después se puede afinar espacio por espacio.
        spaces: spaces.map((s) => ({
          name: s.name.trim(),
          spaceType: s.spaceType,
          basePriceHour: normalizeMoney(s.basePriceHour),
          capacity: Number(s.capacity) || 1,
          autoApprove: s.autoApprove,
          photos: s.photos,
          amenities: s.amenities,
          categoryIds: s.categoryIds,
          availability: openSlots(schedule),
        })),
      }),
    onSuccess: (venue) => {
      toast.success("¡Local publicado!", "Ya puede recibir reservas.");
      void queryClient.invalidateQueries({ queryKey: ["venues", "mine"] });
      router.replace(`/(owner)/venue/${venue.id}` as never);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos publicar el local.")),
  });

  // ---- validación por paso: el botón dice qué falta en vez de fallar al final ----
  const stepErrors: string[] = [];
  if (step === 0) {
    if (!name.trim()) stepErrors.push("Ponele un nombre al local");
    if (!address.trim()) stepErrors.push("Falta la dirección");
    if (!city.trim()) stepErrors.push("Falta la ciudad");
    if (!point) stepErrors.push("Marcá en el mapa dónde queda el local");
  }
  if (step === 1) {
    spaces.forEach((s, i) => {
      const label = s.name.trim() || `Espacio ${i + 1}`;
      if (!s.name.trim()) stepErrors.push(`Ponele nombre al espacio ${i + 1}`);
      if (!normalizeMoney(s.basePriceHour)) stepErrors.push(`Falta el precio por hora de ${label}`);
    });
  }
  if (step === 2) {
    if (openSlots(schedule).length === 0) stepErrors.push("Dejá abierto al menos un día");
    if (schedule.some((s) => s.isAvailable && s.closeTime <= s.openTime)) {
      stepErrors.push("Hay un día con el cierre antes de la apertura");
    }
  }
  const canAdvance = stepErrors.length === 0;
  const isLast = step === STEPS.length - 1;

  function next() {
    if (!canAdvance) {
      setTouched(true);
      return;
    }
    setTouched(false);
    if (isLast) create.mutate();
    else setStep((s) => s + 1);
  }

  function back() {
    if (step === 0) router.back();
    else setStep((s) => s - 1);
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      {/* Cabecera con progreso: siempre se ve en qué paso está y cuánto falta. */}
      <View className="border-b border-border px-4 pb-3 pt-1">
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={back}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={step === 0 ? "Volver a mis locales" : "Paso anterior"}
            className="-ml-2 size-10 items-center justify-center rounded-full"
          >
            <ArrowLeft size={22} color={colors.foreground} />
          </Pressable>
          <View className="min-w-0 flex-1">
            <Text variant="heading" numberOfLines={1}>
              {STEPS[step].title}
            </Text>
            <Text variant="label" muted numberOfLines={1}>
              {STEPS[step].hint}
            </Text>
          </View>
          <Text variant="label" muted className="tabular-nums">
            {step + 1}/{STEPS.length}
          </Text>
        </View>

        <View className="mt-2.5 flex-row gap-1.5">
          {STEPS.map((s, i) => (
            <View
              key={s.title}
              className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-border")}
            />
          ))}
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
        keyboardVerticalOffset={0}
      >
        <ScrollView contentContainerClassName="gap-4 px-4 py-5" keyboardShouldPersistTaps="handled">
          {step === 0 ? (
            <>
              <Field label="Nombre del local">
                <Input value={name} onChangeText={setName} placeholder="Ej: Estudio Güemes" />
              </Field>

              <Field label="Descripción (opcional)">
                <Textarea
                  value={description}
                  onChangeText={setDescription}
                  maxLength={1000}
                  placeholder="Contá cómo es el lugar: luz natural, barrio tranquilo, a una cuadra del centro…"
                />
              </Field>

              <Field label="Dirección">
                <Input value={address} onChangeText={setAddress} placeholder="Av. Colón 1234" />
              </Field>

              <Field label="Ciudad">
                <Input value={city} onChangeText={setCity} />
              </Field>

              <View className="gap-2">
                <View>
                  <Text variant="label" className="font-medium">
                    ¿Dónde queda?
                  </Text>
                  <Text variant="label" muted>
                    Es lo que usamos para mostrarte a los profesionales que buscan cerca.
                  </Text>
                </View>
                {/* Sin campos de latitud/longitud, y sin depender del GPS: el mapa siempre
                    deja marcar el punto, incluso con el permiso de ubicación negado. */}
                <LocationPicker value={point} onChange={setPoint} />
              </View>
            </>
          ) : null}

          {step === 1 ? (
            <>
              {spaces.map((s, i) => (
                <SpaceEditor
                  key={s.key}
                  space={s}
                  index={i}
                  canRemove={spaces.length > 1}
                  categories={categoriesQuery.data ?? []}
                  onChange={(patch) =>
                    setSpaces((prev) => prev.map((x) => (x.key === s.key ? { ...x, ...patch } : x)))
                  }
                  onRemove={() => setSpaces((prev) => prev.filter((x) => x.key !== s.key))}
                />
              ))}
              <Pressable
                onPress={() => setSpaces((prev) => [...prev, emptySpace()])}
                accessibilityRole="button"
                className="min-h-14 flex-row items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border"
                style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
              >
                <Plus size={16} color={colors.primary} />
                <Text variant="body" className="font-semibold text-primary">
                  Agregar otro espacio
                </Text>
              </Pressable>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <View className="rounded-xl bg-muted px-3.5 py-3">
                <Text variant="label" muted>
                  Este horario se aplica a{" "}
                  <Text variant="label" className="font-semibold">
                    {spaces.length === 1 ? "tu espacio" : `los ${spaces.length} espacios`}
                  </Text>
                  . Después podés ajustar cada uno por separado.
                </Text>
              </View>

              <ScheduleEditor slots={schedule} onChange={setSchedule} />

              {/* Resumen final: qué se va a publicar exactamente. */}
              <Card className="gap-1 p-4">
                <View className="flex-row items-center gap-2.5">
                  <Flexi mood="festeja" size={36} />
                  <Text variant="caption">Vas a publicar</Text>
                </View>
                <Text variant="heading" className="mt-1">
                  {name.trim() || "Tu local"}
                </Text>
                <Text variant="label" muted>
                  {address.trim()}
                  {city.trim() ? `, ${city.trim()}` : ""}
                </Text>
                <Text variant="label" muted>
                  {describeSchedule(schedule)}
                </Text>
                <View className="mt-3 gap-1.5 border-t border-border pt-3">
                  {spaces.map((s, i) => (
                    <View key={s.key} className="flex-row items-baseline justify-between gap-3">
                      <Text variant="label" numberOfLines={1} className="flex-1">
                        {s.name.trim() || `Espacio ${i + 1}`}
                      </Text>
                      <Text variant="label" className="font-semibold tabular-nums">
                        {normalizeMoney(s.basePriceHour)
                          ? `${formatMoney(normalizeMoney(s.basePriceHour))}/h`
                          : "—"}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </>
          ) : null}

          {touched && stepErrors.length > 0 ? (
            <View className="rounded-xl border border-destructive/40 bg-destructive/5 p-3.5">
              <Text variant="label" className="font-bold text-destructive">
                Falta completar:
              </Text>
              {stepErrors.map((e) => (
                <Text key={e} variant="label" className="mt-0.5 text-destructive">
                  · {e}
                </Text>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Barra de acción fija: el botón principal siempre al alcance del pulgar. */}
      <View
        className="border-t border-border bg-card px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 12) }}
      >
        <Button size="lg" loading={create.isPending} onPress={next}>
          {isLast ? (
            <>
              <Check size={16} color={colors.primaryForeground} />
              <Text variant="label" className="font-semibold text-primary-foreground">
                Publicar local
              </Text>
            </>
          ) : (
            "Continuar"
          )}
        </Button>
      </View>
    </SafeAreaView>
  );
}
