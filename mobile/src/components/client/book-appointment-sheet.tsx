import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Check, Clock, LocateFixed, MapPin } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DayStrip } from "@/components/ui/day-strip";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { appointmentsApi } from "@/lib/api/appointments";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { useAuth } from "@/lib/auth/auth-context";
import { startOfDay, toDateKey } from "@/lib/datetime";
import { formatMoney } from "@/lib/format";
import { useGeolocation } from "@/lib/use-geolocation";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";

interface ServiceOption {
  id: string;
  name: string;
  durationMin: number;
  price: string;
}

const HOUR = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * Reserva de turno del cliente.
 *
 * Sólo se ofrecen horarios que el profesional realmente atiende y que no estén tomados: el
 * endpoint `/professionals/:slug/slots` ya cruza su horario semanal con los turnos vendidos.
 * La ubicación sale del GPS del teléfono — es lo que decide qué locales se le proponen
 * después al profesional, ordenados por cercanía al cliente.
 */
export function BookAppointmentSheet({
  open,
  onClose,
  professionalId,
  professionalSlug,
  services,
}: {
  open: boolean;
  onClose: () => void;
  professionalId: string;
  professionalSlug: string;
  services: ServiceOption[];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status: geoStatus, coords, request: requestGeo } = useGeolocation();

  const [selected, setSelected] = useState<string[]>([]);
  const today = useMemo(() => startOfDay(new Date()), []);
  const [day, setDay] = useState<Date>(today);
  const [slot, setSlot] = useState<string | null>(null);

  const chosen = services.filter((s) => selected.includes(s.id));
  const totalMin = chosen.reduce((acc, s) => acc + s.durationMin, 0);
  const totalPrice = chosen.reduce((acc, s) => acc + Number(s.price), 0);

  const slotsQuery = useQuery({
    queryKey: ["slots", professionalSlug, toDateKey(day), totalMin],
    queryFn: () => professionalsApi.availableSlots(professionalSlug, toDateKey(day), totalMin),
    // Sin servicios elegidos no sabemos cuánto dura el turno, así que no hay nada que pedir.
    enabled: open && totalMin > 0,
  });

  // Si cambian los servicios o el día, el horario elegido deja de ser válido.
  useEffect(() => {
    setSlot(null);
  }, [day, totalMin]);

  const mutation = useMutation({
    mutationFn: () =>
      appointmentsApi.request({
        professionalId,
        serviceIds: selected,
        startDatetime: slot as string,
        clientRefLatitude: coords.lat,
        clientRefLongitude: coords.lng,
      }),
    onSuccess: (appt) => {
      toast.success("¡Listo! Le avisamos al profesional.");
      void queryClient.invalidateQueries({ queryKey: ["appointments", "mine"] });
      onClose();
      router.push(`/(client)/appointment/${appt.id}` as never);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos crear la solicitud.")),
  });

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const slots = slotsQuery.data?.slots ?? [];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Reservar turno"
      description="Elegí qué te vas a hacer y cuándo."
      footer={
        <>
          <View className="flex-row items-baseline justify-between">
            <Text variant="label" muted>
              {totalMin > 0 ? `${totalMin} min` : "Sin servicios"}
            </Text>
            <Text variant="title">{formatMoney(totalPrice)}</Text>
          </View>
          <Button
            size="lg"
            loading={mutation.isPending}
            disabled={!slot}
            onPress={() => mutation.mutate()}
          >
            {slot ? `Pedir turno · ${HOUR.format(new Date(slot))}` : "Elegí un horario"}
          </Button>
        </>
      }
    >
      <View className="gap-5 pt-1">
        {/* 1. Servicios */}
        <View className="gap-2">
          <Text variant="label" className="font-semibold">
            ¿Qué te hacés?
          </Text>
          {services.length === 0 ? (
            <Text variant="label" muted>
              Este profesional todavía no cargó servicios.
            </Text>
          ) : (
            services.map((s) => {
              const active = selected.includes(s.id);
              return (
                <Pressable
                  key={s.id}
                  onPress={() => toggle(s.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  className={cn(
                    "flex-row items-center gap-3 rounded-xl border p-3",
                    active ? "border-primary bg-accent" : "border-border bg-card",
                  )}
                  style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
                >
                  <View
                    className={cn(
                      "size-5 items-center justify-center rounded-md border",
                      active ? "border-primary bg-primary" : "border-input",
                    )}
                  >
                    {active ? (
                      <Check size={13} color={colors.primaryForeground} strokeWidth={3} />
                    ) : null}
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text variant="body" numberOfLines={1} className="font-medium">
                      {s.name}
                    </Text>
                    <Text variant="label" muted>
                      {s.durationMin} min
                    </Text>
                  </View>
                  <Text variant="body" className="font-semibold">
                    {formatMoney(s.price)}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>

        {/* 2. Día */}
        <View className="gap-2">
          <Text variant="label" className="font-semibold">
            ¿Qué día?
          </Text>
          {/* El carrusel sangra hasta el borde: adentro de la hoja el padding es de 20px. */}
          <View className="-mx-5">
            <View className="px-1">
              <DayStrip value={day} onChange={setDay} days={21} className="mx-0" />
            </View>
          </View>
        </View>

        {/* 3. Horario */}
        <View className="gap-2">
          <View className="flex-row items-center gap-1.5">
            <Clock size={14} color={colors.mutedForeground} />
            <Text variant="label" className="font-semibold">
              ¿A qué hora?
            </Text>
          </View>

          {totalMin === 0 ? (
            <View className="rounded-xl bg-muted px-3.5 py-3">
              <Text variant="label" muted>
                Elegí al menos un servicio para ver los horarios libres.
              </Text>
            </View>
          ) : slotsQuery.isLoading ? (
            <View className="flex-row flex-wrap gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-11 w-[22%]" />
              ))}
            </View>
          ) : slots.length === 0 ? (
            <View className="rounded-xl border border-dashed border-border px-3.5 py-4">
              <Text variant="label" muted className="text-center">
                No hay horarios libres ese día. Probá con otro.
              </Text>
            </View>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {slots.map((iso) => {
                const active = slot === iso;
                return (
                  <Pressable
                    key={iso}
                    onPress={() => setSlot(iso)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    className={cn(
                      "h-11 min-w-[22%] flex-1 items-center justify-center rounded-lg border px-2",
                      active ? "border-primary bg-primary" : "border-border bg-card",
                    )}
                    style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
                  >
                    <Text
                      variant="label"
                      className={cn(
                        "font-semibold tabular-nums",
                        active && "text-primary-foreground",
                      )}
                    >
                      {HOUR.format(new Date(iso))}
                    </Text>
                  </Pressable>
                );
              })}
              {/* Relleno para que la última fila no estire las pastillas restantes. */}
              {slots.length % 4 !== 0
                ? Array.from({ length: 4 - (slots.length % 4) }).map((_, i) => (
                    <View key={`f${i}`} className="h-0 min-w-[22%] flex-1" />
                  ))
                : null}
            </View>
          )}
        </View>

        {/* 4. Ubicación de referencia */}
        <View className="gap-2">
          <View className="flex-row items-center gap-1.5">
            <MapPin size={14} color={colors.mutedForeground} />
            <Text variant="label" className="font-semibold">
              ¿Desde dónde vas?
            </Text>
          </View>
          <Text variant="label" muted>
            Con esto le proponemos al profesional los locales más cercanos a vos.
          </Text>
          {geoStatus === "ready" ? (
            <Card className="flex-row items-center gap-2 bg-accent p-3">
              <Text variant="label" className="flex-1">
                Usando tu ubicación actual.
              </Text>
              <Pressable accessibilityRole="button" onPress={requestGeo} hitSlop={8}>
                <Text variant="label" className="font-semibold text-primary">
                  Actualizar
                </Text>
              </Pressable>
            </Card>
          ) : (
            <Button variant="outline" onPress={requestGeo} loading={geoStatus === "locating"}>
              <LocateFixed size={16} color={colors.foreground} />
              <Text variant="label" className="font-semibold">
                {geoStatus === "locating" ? "Buscando…" : "Usar mi ubicación"}
              </Text>
            </Button>
          )}
        </View>
      </View>
    </Sheet>
  );
}

/** Botón de reserva con su portón de sesión: si no hay cuenta de cliente, no abre la hoja. */
export function BookAppointmentButton({
  professionalId,
  professionalSlug,
  services,
}: {
  professionalId: string;
  professionalSlug: string;
  services: ServiceOption[];
}) {
  const { isAuthenticated, hasApprovedRole } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function tryOpen() {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }
    if (!hasApprovedRole("CLIENT")) {
      toast.error("Necesitás una cuenta de cliente para reservar.");
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <Button size="lg" onPress={tryOpen}>
        Reservar turno
      </Button>
      <BookAppointmentSheet
        open={open}
        onClose={() => setOpen(false)}
        professionalId={professionalId}
        professionalSlug={professionalSlug}
        services={services}
      />
    </>
  );
}
