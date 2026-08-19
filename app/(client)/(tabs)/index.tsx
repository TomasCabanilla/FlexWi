import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ChevronRight, MapPin, Search, Sparkles } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { categoryIcon } from "@/components/client/category-icon";
import { ProCard } from "@/components/client/pro-card";
import { Screen, ScreenScroll, Section } from "@/components/shared/screen";
import { StatusBadge, appointmentMeta } from "@/components/shared/status-badge";
import { TopBar } from "@/components/shared/top-bar";
import { PressableCard } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { appointmentsApi } from "@/lib/api/appointments";
import { catalogApi } from "@/lib/api/catalog";
import { professionalsApi } from "@/lib/api/professionals";
import { useAuth } from "@/lib/auth/auth-context";
import { cardShadow, colors } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";

const ACTIVE_STATUSES = [
  "REQUESTED",
  "LOCATION_PROPOSED",
  "RENEGOTIATING",
  "CONFIRMED",
  "IN_PROGRESS",
];

/** Los tres pasos del modelo. Sin esto la app no explica por qué el turno no es inmediato. */
const HOW_IT_WORKS = [
  {
    n: "1",
    title: "Elegís profesional y horario",
    body: "Tu horario queda reservado al instante.",
  },
  {
    n: "2",
    title: "Te proponen dónde",
    body: "El local más cercano a vos, con distancia y mapa.",
  },
  { n: "3", title: "Confirmás y listo", body: "Recibís el código que mostrás al llegar." },
];

export default function ClientHome() {
  const { user } = useAuth();
  const router = useRouter();
  const { status: geoStatus, coords } = useGeolocation();

  const apptsQuery = useQuery({
    queryKey: ["appointments", "mine"],
    queryFn: () => appointmentsApi.mine(),
  });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });
  const nearbyQuery = useQuery({
    queryKey: ["discover", "home", coords.lat, coords.lng],
    queryFn: () =>
      professionalsApi.discover({ lat: coords.lat, lng: coords.lng, radiusKm: 25, limit: 10 }),
    enabled: geoStatus !== "locating",
  });

  const upcoming = (apptsQuery.data ?? [])
    .filter((a) => ACTIVE_STATUSES.includes(a.status))
    .sort((a, b) => +new Date(a.startDatetime) - +new Date(b.startDatetime));
  const nextAppt = upcoming[0];

  const pros = nearbyQuery.data ?? [];
  // Mejor puntuados: mismo conjunto, otro orden. Dar dos entradas distintas al catálogo es
  // lo que hace que la pantalla se sienta llena sin inventar contenido.
  const topRated = [...pros]
    .filter((p) => Number(p.averageRating) > 0)
    .sort((a, b) => Number(b.averageRating) - Number(a.averageRating))
    .slice(0, 6);

  return (
    <Screen>
      <TopBar basePath="/(client)" />

      <ScreenScroll
        refreshing={apptsQuery.isFetching && !apptsQuery.isLoading}
        onRefresh={() => {
          void apptsQuery.refetch();
          void nearbyQuery.refetch();
        }}
        contentClassName="gap-6 pt-1"
      >
        <View>
          <Text variant="display">Hola, {user?.firstName ?? ""}</Text>
          <Text variant="body" muted className="mt-1">
            ¿Con quién querés reservar hoy?
          </Text>
        </View>

        {/* Buscador elevado: es la acción principal de la pantalla, no un campo más. */}
        <Pressable
          onPress={() => router.push("/(client)/explore" as never)}
          accessibilityRole="button"
          accessibilityLabel="Buscar profesionales"
          className="flex-row items-center gap-3 rounded-full border border-border bg-card px-4 py-3"
          style={cardShadow}
        >
          <Search size={19} color={colors.foreground} />
          <View className="min-w-0 flex-1">
            <Text variant="label" className="font-semibold">
              Buscá un servicio
            </Text>
            <Text variant="label" muted numberOfLines={1}>
              Barbería · Peluquería · Manicura · Estética
            </Text>
          </View>
        </Pressable>

        {/* Rubros con ícono: se reconocen sin leer. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-5 px-4"
          className="-mx-4 grow-0"
        >
          {(categoriesQuery.data ?? []).map((c) => {
            const Icon = categoryIcon(c.slug);
            return (
              <Pressable
                key={c.id}
                onPress={() => router.push(`/(client)/explore?categoria=${c.slug}` as never)}
                accessibilityRole="button"
                className="w-[64px] items-center gap-1.5"
                style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
              >
                <View className="size-14 items-center justify-center rounded-2xl bg-accent">
                  <Icon size={22} color={colors.accentForeground} />
                </View>
                <Text variant="label" numberOfLines={1} className="text-center font-medium">
                  {c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {nextAppt ? (
          <Section title="Tu próximo turno">
            <PressableCard
              onPress={() => router.push(`/(client)/appointment/${nextAppt.id}` as never)}
              className="gap-2 p-4"
            >
              <View className="flex-row items-start justify-between gap-2">
                <Text variant="heading" numberOfLines={1} className="flex-1">
                  {nextAppt.professional
                    ? `${nextAppt.professional.user.firstName} ${nextAppt.professional.user.lastName}`
                    : "Tu turno"}
                </Text>
                <StatusBadge map={appointmentMeta} value={nextAppt.status} />
              </View>
              <Text variant="label" muted>
                {new Date(nextAppt.startDatetime).toLocaleString("es-AR", {
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })}
                {" · "}
                {nextAppt.totalDurationMin} min
              </Text>
              {nextAppt.proposedVenue ? (
                <View className="flex-row items-center gap-1">
                  <MapPin size={12} color={colors.mutedForeground} />
                  <Text variant="label" muted numberOfLines={1} className="flex-1">
                    {nextAppt.proposedVenue.name}
                  </Text>
                </View>
              ) : null}
            </PressableCard>
          </Section>
        ) : null}

        <Section
          title="Cerca tuyo"
          action={
            <Pressable
              onPress={() => router.push("/(client)/explore" as never)}
              accessibilityRole="button"
              hitSlop={8}
              className="flex-row items-center gap-0.5"
            >
              <Text variant="label" className="font-semibold text-primary">
                Ver todos
              </Text>
              <ChevronRight size={14} color={colors.primary} />
            </Pressable>
          }
        >
          {nearbyQuery.isLoading ? (
            <View className="flex-row gap-3">
              {[0, 1].map((i) => (
                <View key={i} className="w-[260px] gap-2.5">
                  <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </View>
              ))}
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-3 px-4"
              className="-mx-4 grow-0"
            >
              {pros.map((p) => (
                <ProCard
                  key={p.id}
                  pro={p}
                  variant="carousel"
                  onPress={() => router.push(`/pro/${p.slug}` as never)}
                />
              ))}
            </ScrollView>
          )}
        </Section>

        {topRated.length > 0 ? (
          <Section title="Los mejor puntuados">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-3 px-4"
              className="-mx-4 grow-0"
            >
              {topRated.map((p) => (
                <ProCard
                  key={p.id}
                  pro={p}
                  variant="carousel"
                  onPress={() => router.push(`/pro/${p.slug}` as never)}
                />
              ))}
            </ScrollView>
          </Section>
        ) : null}

        {/* Cierra la pantalla explicando el modelo: por qué el turno no se confirma solo. */}
        <Section title="Cómo funciona">
          <View className="gap-2.5 rounded-2xl border border-border bg-card p-4" style={cardShadow}>
            <View className="flex-row items-center gap-2">
              <Sparkles size={16} color={colors.primary} />
              <Text variant="heading">Reservás vos, el lugar lo ponen ellos</Text>
            </View>
            {HOW_IT_WORKS.map((step) => (
              <View key={step.n} className="flex-row items-start gap-3">
                <View className="size-6 items-center justify-center rounded-full bg-accent">
                  <Text className="text-[12px] font-bold text-accent-foreground">{step.n}</Text>
                </View>
                <View className="min-w-0 flex-1">
                  <Text variant="label" className="font-semibold">
                    {step.title}
                  </Text>
                  <Text variant="label" muted>
                    {step.body}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </Section>
      </ScreenScroll>
    </Screen>
  );
}
