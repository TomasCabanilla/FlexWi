import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  BadgeCheck,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  X,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { SpacesMap, type MapMarkerData } from "@/components/map/map-view";
import { ProCard, formatDistance } from "@/components/client/pro-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen } from "@/components/shared/screen";
import { RatingStars } from "@/components/shared/star-rating";
import { Avatar } from "@/components/ui/avatar";
import { PressableCard } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Chip, ChipRow } from "@/components/ui/segmented";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { catalogApi } from "@/lib/api/catalog";
import { professionalsApi } from "@/lib/api/professionals";
import { formatMoney, formatPricePin } from "@/lib/format";
import { colors, toastShadow } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";
import type { DiscoveredProfessional } from "@/lib/api/types";

const RADIUS_OPTIONS = [5, 10, 25, 50];

export default function ExploreScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ categoria?: string }>();
  const { status: geoStatus, coords, request: requestGeo } = useGeolocation();

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [radiusKm, setRadiusKm] = useState(25);
  const [view, setView] = useState<"list" | "map">("list");
  /** Profesional destacado desde el mapa: se muestra en una tarjeta flotante abajo. */
  const [activeId, setActiveId] = useState<string | null>(null);

  // Evita disparar una búsqueda por cada tecla.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  // Permite entrar ya filtrado desde los chips de rubro del home.
  useEffect(() => {
    if (!params.categoria || !categoriesQuery.data) return;
    const match = categoriesQuery.data.find((c) => c.slug === params.categoria);
    if (match) setCategoryId(match.id);
  }, [params.categoria, categoriesQuery.data]);

  const searchQuery = useQuery({
    queryKey: ["discover", coords.lat, coords.lng, radiusKm, categoryId, debouncedQ],
    queryFn: () =>
      professionalsApi.discover({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        categoryId,
        q: debouncedQ || undefined,
      }),
    enabled: geoStatus !== "locating",
  });

  const pros = useMemo(() => searchQuery.data ?? [], [searchQuery.data]);

  /**
   * Un pin por profesional, con el precio desde. Es lo que se compara al elegir: plata contra
   * distancia. Los que no tienen coordenadas no se pinchan (no se puede inventar dónde están).
   */
  const markers: MapMarkerData[] = pros
    .filter(
      (p) => Number.isFinite(Number(p.location?.lat)) && Number.isFinite(Number(p.location?.lng)),
    )
    .map((p) => ({
      id: p.id,
      lat: Number(p.location.lat),
      lng: Number(p.location.lng),
      label: p.priceFrom ? formatPricePin(p.priceFrom) : p.displayName.split(" ")[0],
      selected: p.id === activeId,
    }));

  const active = pros.find((p) => p.id === activeId) ?? null;

  return (
    <Screen>
      <View className="gap-3 px-4 pb-3 pt-1">
        <View className="relative justify-center">
          <View className="absolute left-3.5 z-10">
            <Search size={18} color={colors.mutedForeground} />
          </View>
          <Input
            value={q}
            onChangeText={setQ}
            placeholder="Buscá un profesional o servicio"
            className="pl-11"
            autoCapitalize="none"
            returnKeyType="search"
          />
        </View>

        <ChipRow>
          <Chip active={!categoryId} onPress={() => setCategoryId(undefined)}>
            Todos
          </Chip>
          {(categoriesQuery.data ?? []).map((c) => (
            <Chip key={c.id} active={categoryId === c.id} onPress={() => setCategoryId(c.id)}>
              {c.name}
            </Chip>
          ))}
        </ChipRow>

        <ChipRow>
          {RADIUS_OPTIONS.map((r) => (
            <Chip key={r} active={radiusKm === r} onPress={() => setRadiusKm(r)}>
              {`${r} km`}
            </Chip>
          ))}
          <Pressable
            onPress={requestGeo}
            hitSlop={6}
            accessibilityRole="button"
            className="h-9 flex-row items-center gap-1.5 rounded-full px-3"
          >
            <LocateFixed
              size={14}
              color={geoStatus === "ready" ? colors.primary : colors.mutedForeground}
            />
            <Text variant="label" className="font-medium">
              {geoStatus === "ready" ? "Tu ubicación" : "Activar ubicación"}
            </Text>
          </Pressable>
        </ChipRow>

        <Text variant="label" muted>
          {searchQuery.isLoading
            ? "Buscando cerca tuyo…"
            : `${pros.length} ${pros.length === 1 ? "profesional" : "profesionales"} a menos de ${radiusKm} km`}
        </Text>
      </View>

      {view === "map" ? (
        <View className="flex-1">
          <SpacesMap
            markers={markers}
            userLocation={geoStatus === "ready" ? coords : undefined}
            radiusKm={radiusKm}
            onMarkerPress={setActiveId}
          />

          {/* Tarjeta del pin tocado: decidir sin volver a la lista.

              La "X" va FUERA de la tarjeta y superpuesta, no adentro: la tarjeta ya es un
              botón, y en HTML un botón no puede contener otro (react-native-web los traduce
              a <button> de verdad). Anidados, el navegador rompe el árbol y el toque se
              vuelve impredecible. */}
          {active ? (
            <View className="absolute inset-x-4 bottom-24">
              <PressableCard
                onPress={() => router.push(`/pro/${active.slug}` as never)}
                accessibilityLabel={`Ver el perfil de ${active.displayName}`}
                className="flex-row items-center gap-3 p-3 pr-11"
              >
                <Avatar
                  url={active.avatarUrl}
                  firstName={active.displayName.split(" ")[0]}
                  lastName={active.displayName.split(" ")[1]}
                  size={52}
                  rounded="xl"
                />
                <View className="min-w-0 flex-1">
                  <Text variant="heading" numberOfLines={1}>
                    {active.displayName}
                  </Text>
                  <Text variant="label" muted numberOfLines={1}>
                    {active.categories.map((c) => c.name).join(" · ")}
                  </Text>
                  <View className="mt-0.5 flex-row flex-wrap items-center gap-x-3">
                    <RatingStars rating={active.averageRating} size={12} />
                    {active.distanceKm !== null ? (
                      <Text variant="label" muted>
                        {formatDistance(active.distanceKm)}
                      </Text>
                    ) : null}
                    {active.priceFrom ? (
                      <Text variant="label" className="font-semibold">
                        desde {formatMoney(active.priceFrom)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </PressableCard>

              <Pressable
                onPress={() => setActiveId(null)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                className="absolute right-2 top-2 size-8 items-center justify-center rounded-full bg-muted"
              >
                <X size={14} color={colors.mutedForeground} />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : searchQuery.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={4} />
        </View>
      ) : (
        <FlatList
          data={pros}
          keyExtractor={(p) => p.id}
          contentContainerClassName="gap-3 px-4 pb-24"
          renderItem={({ item }) => (
            <ProCard pro={item} onPress={() => router.push(`/pro/${item.slug}` as never)} />
          )}
          ListEmptyComponent={
            <EmptyState
              mood="busca"
              title="No encontramos profesionales cerca"
              description="Probá ampliar el radio de búsqueda o sacar los filtros."
            />
          }
        />
      )}

      {/* Alternar lista/mapa: mismo patrón que el buscador de espacios del profesional. */}
      {markers.length > 0 ? (
        <Pressable
          onPress={() => {
            setView((v) => (v === "list" ? "map" : "list"));
            setActiveId(null);
          }}
          accessibilityRole="button"
          className="absolute bottom-6 flex-row items-center gap-2 self-center rounded-full bg-foreground px-5 py-3"
          style={toastShadow}
        >
          {view === "list" ? (
            <MapIcon size={16} color={colors.background} />
          ) : (
            <List size={16} color={colors.background} />
          )}
          <Text variant="label" className="font-bold text-background">
            {view === "list" ? "Mapa" : "Lista"}
          </Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}
