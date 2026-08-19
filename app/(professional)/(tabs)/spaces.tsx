import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Building2, Clock, List, LocateFixed, Map as MapIcon, MapPin } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SpacesMap, type MapMarkerData } from "@/components/map/map-view";
import {
  WhenPicker,
  defaultWhen,
  minutesToLabel,
  whenToRange,
  type WhenValue,
} from "@/components/professional/when-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { PhotoCarousel } from "@/components/shared/photo-carousel";
import { Screen } from "@/components/shared/screen";
import { spaceTypeLabels } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip, ChipRow } from "@/components/ui/segmented";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { availabilityApi } from "@/lib/api/availability";
import { catalogApi } from "@/lib/api/catalog";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { rentalsApi } from "@/lib/api/rentals";
import { formatMoney, formatPricePin } from "@/lib/format";
import { colors, toastShadow } from "@/lib/theme";
import { useGeolocation } from "@/lib/use-geolocation";
import type { AvailableSpace } from "@/lib/api/types";

const RADIUS_OPTIONS = [5, 10, 25, 50];

/**
 * Buscador de espacios para alquilar.
 *
 * Cambio respecto de la web: allá lista y mapa convivían lado a lado en escritorio. En un
 * teléfono no entran los dos, así que se alternan con un botón flotante — el patrón de
 * cualquier app de búsqueda con mapa.
 */
export default function SearchSpaces() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status: geoStatus, coords, request: requestGeo } = useGeolocation();

  const [when, setWhen] = useState<WhenValue>(() => defaultWhen());
  const [radiusKm, setRadiusKm] = useState(25);
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  /** Local resaltado (no espacio): un local puede tener varios espacios en el mismo punto. */
  const [activeVenueId, setActiveVenueId] = useState<string | null>(null);

  const { start, end } = whenToRange(when);
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const hours = when.durationH;

  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });
  const profileQuery = useQuery({
    queryKey: ["professional", "me"],
    queryFn: () => professionalsApi.myProfile(),
    retry: false,
  });

  /**
   * Arranca filtrado por el rubro del profesional: un barbero entra y ve barberías, no
   * camillas de estética. Si toca los chips manualmente, respetamos su elección.
   */
  const myCategoryId = profileQuery.data?.categories?.[0]?.category.id;
  useEffect(() => {
    if (!categoryTouched && myCategoryId) setCategoryId(myCategoryId);
  }, [myCategoryId, categoryTouched]);

  function pickCategory(id: string | undefined) {
    setCategoryTouched(true);
    setCategoryId(id);
  }

  const searchQuery = useQuery({
    queryKey: ["available-spaces", startIso, endIso, coords.lat, coords.lng, radiusKm, categoryId],
    queryFn: () =>
      availabilityApi.findSpaces({
        start: startIso,
        end: endIso,
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        categoryId,
      }),
    enabled: geoStatus !== "locating",
  });

  const spaces = useMemo(() => searchQuery.data ?? [], [searchQuery.data]);

  /**
   * Un grupo por LOCAL, no por espacio: varios espacios del mismo local comparten
   * coordenadas exactas y sus pines se taparían entre sí. Cada grupo muestra el precio más
   * barato y cuántos espacios hay.
   */
  const venues = useMemo(() => {
    const byVenue = new Map<
      string,
      { venue: AvailableSpace["venue"]; spaces: AvailableSpace[]; distanceKm: number | null }
    >();
    for (const s of spaces) {
      const entry = byVenue.get(s.venue.id);
      if (entry) entry.spaces.push(s);
      else byVenue.set(s.venue.id, { venue: s.venue, spaces: [s], distanceKm: s.distanceKm });
    }
    // Galería del local = fotos de sus espacios, deduplicadas por URL.
    return Array.from(byVenue.values()).map((v) => {
      const seen = new Set<string>();
      const photos = v.spaces
        .flatMap((s) => s.photos ?? [])
        .filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)));
      return { ...v, photos };
    });
  }, [spaces]);

  const markers: MapMarkerData[] = venues.map((v) => {
    const cheapest = Math.min(...v.spaces.map((s) => Number(s.basePriceHour)));
    return {
      id: v.venue.id,
      lat: Number(v.venue.lat),
      lng: Number(v.venue.lng),
      label:
        v.spaces.length > 1
          ? `${formatPricePin(cheapest)}/h · ${v.spaces.length}`
          : `${formatPricePin(cheapest)}/h`,
      selected: v.venue.id === activeVenueId,
    };
  });

  const rent = useMutation({
    mutationFn: (spaceId: string) =>
      rentalsApi.create({ spaceId, startDatetime: startIso, endDatetime: endIso }),
    onSuccess: () => {
      toast.success("¡Espacio reservado!", "Ya lo tenés en Mis bloques.");
      void queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
      router.push("/(professional)/rentals" as never);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos reservar ese espacio.")),
  });

  const rangeLabel = `${minutesToLabel(when.startMinutes)}–${minutesToLabel(
    when.startMinutes + hours * 60,
  )}`;

  return (
    <Screen>
      {/* Filtros fijos arriba: cambiar el horario es la acción más repetida de esta pantalla. */}
      <View className="gap-3 border-b border-border bg-background px-4 pb-3 pt-1">
        <WhenPicker value={when} onChange={setWhen} />

        {/* Rubro primero: es el filtro que más recorta (un barbero no quiere ver camillas). */}
        <ChipRow>
          <Chip active={!categoryId} onPress={() => pickCategory(undefined)}>
            Todos los rubros
          </Chip>
          {(categoriesQuery.data ?? []).map((c) => (
            <Chip key={c.id} active={categoryId === c.id} onPress={() => pickCategory(c.id)}>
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
            accessibilityRole="button"
            onPress={requestGeo}
            hitSlop={6}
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
            ? "Buscando espacios libres…"
            : `${spaces.length} ${spaces.length === 1 ? "espacio libre" : "espacios libres"} · ${rangeLabel} (${hours} h)`}
        </Text>
      </View>

      {view === "map" ? (
        <View className="flex-1">
          <SpacesMap
            markers={markers}
            userLocation={geoStatus === "ready" ? coords : undefined}
            radiusKm={radiusKm}
            onMarkerPress={(id) => {
              setActiveVenueId(id);
              setView("list");
            }}
          />
        </View>
      ) : (
        <ScrollView contentContainerClassName="gap-3 px-4 py-4 pb-24">
          {searchQuery.isLoading ? (
            <CardListSkeleton rows={3} />
          ) : searchQuery.isError ? (
            <EmptyState
              icon={Building2}
              title="No pudimos cargar los espacios"
              description={apiErrorMessage(searchQuery.error)}
              action={
                <Button variant="outline" onPress={() => void searchQuery.refetch()}>
                  Reintentar
                </Button>
              }
            />
          ) : venues.length === 0 ? (
            <EmptyState
              mood="busca"
              title="No hay espacios libres en ese horario"
              description="Probá otro día u horario, o ampliá el radio de búsqueda."
              action={
                radiusKm < 50 ? (
                  <Button variant="outline" onPress={() => setRadiusKm(50)}>
                    Ampliar a 50 km
                  </Button>
                ) : null
              }
            />
          ) : (
            venues.map((v) => (
              <Card
                key={v.venue.id}
                className={
                  v.venue.id === activeVenueId
                    ? "overflow-hidden border-primary/50"
                    : "overflow-hidden"
                }
              >
                {v.photos.length > 0 ? (
                  <PhotoCarousel photos={v.photos} aspectRatio={16 / 9} />
                ) : null}

                <View className="flex-row items-start justify-between gap-3 p-4">
                  <View className="min-w-0 flex-1">
                    <Text variant="heading" numberOfLines={1}>
                      {v.venue.name}
                    </Text>
                    <View className="mt-0.5 flex-row items-center gap-1">
                      <MapPin size={13} color={colors.mutedForeground} />
                      <Text variant="label" muted numberOfLines={1} className="flex-1">
                        {v.venue.address}
                        {v.distanceKm !== null ? ` · ${v.distanceKm.toFixed(1)} km` : ""}
                      </Text>
                    </View>
                  </View>
                  {v.spaces.length > 1 ? (
                    <View className="rounded-full bg-muted px-2.5 py-1">
                      <Text className="text-[11px] font-bold text-muted-foreground">
                        {v.spaces.length} espacios
                      </Text>
                    </View>
                  ) : null}
                </View>

                {v.spaces.map((s) => (
                  <View
                    key={s.spaceId}
                    className="flex-row items-center justify-between gap-3 border-t border-border px-4 py-3"
                  >
                    <View className="min-w-0 flex-1">
                      <Text variant="body" numberOfLines={1} className="font-medium">
                        {s.spaceName}
                      </Text>
                      <View className="mt-0.5 flex-row items-center gap-1">
                        <Clock size={12} color={colors.mutedForeground} />
                        <Text variant="label" muted>
                          {spaceTypeLabels[s.spaceType] ?? s.spaceType} ·{" "}
                          {formatMoney(s.basePriceHour)}/h
                        </Text>
                      </View>
                    </View>
                    <View className="items-end gap-1">
                      <Text variant="body" className="font-bold">
                        {formatMoney(Number(s.basePriceHour) * hours)}
                      </Text>
                      <Text variant="label" muted>
                        total {hours} h
                      </Text>
                    </View>
                    <Button
                      size="sm"
                      loading={rent.isPending && rent.variables === s.spaceId}
                      disabled={rent.isPending}
                      onPress={() => rent.mutate(s.spaceId)}
                    >
                      Reservar
                    </Button>
                  </View>
                ))}
              </Card>
            ))
          )}
        </ScrollView>
      )}

      {/* Alternar lista/mapa: flotante, al alcance del pulgar y por encima de las tabs. */}
      {markers.length > 0 ? (
        <Pressable
          onPress={() => setView((v) => (v === "list" ? "map" : "list"))}
          accessibilityRole="button"
          className="absolute bottom-6 self-center flex-row items-center gap-2 rounded-full bg-foreground px-5 py-3"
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
