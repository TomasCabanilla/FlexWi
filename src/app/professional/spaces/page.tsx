"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Clock, List, LocateFixed, Map as MapIcon, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DynamicMap, type MapMarker } from "@/components/map/dynamic-map";
import { WhenPicker, defaultWhen, minutesToLabel, whenToRange, type WhenValue } from "@/components/professional/when-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton, Spinner } from "@/components/shared/loading";
import { PhotoCarousel } from "@/components/shared/photo-carousel";
import { availabilityApi } from "@/lib/api/availability";
import { catalogApi } from "@/lib/api/catalog";
import { professionalsApi } from "@/lib/api/professionals";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";
import { formatMoney, formatPricePin } from "@/lib/format";
import { spaceTypeLabels } from "@/lib/status-meta";
import { useGeolocation } from "@/lib/use-geolocation";
import { useIsDesktop } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import type { AvailableSpace } from "@/lib/api/types";

const RADIUS_OPTIONS = [5, 10, 25, 50];

/** Chip de filtro: alto 36px para que sea cómodo de tocar en mobile. */
function FilterChip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full border px-4 text-[13px] font-medium transition-colors active:scale-95",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export default function SearchSpacesPage() {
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
  const isDesktop = useIsDesktop();
  const showMap = isDesktop || view === "map";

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
   * Un pin por LOCAL, no por espacio: varios espacios del mismo local comparten
   * coordenadas exactas y sus pines se tapaban entre sí (solo se veía/clickeaba uno).
   * El pin muestra el precio más barato del local y cuántos espacios hay.
   */
  const venues = useMemo(() => {
    const byVenue = new Map<string, { venue: AvailableSpace["venue"]; spaces: AvailableSpace[]; distanceKm: number | null }>();
    for (const s of spaces) {
      const entry = byVenue.get(s.venue.id);
      if (entry) entry.spaces.push(s);
      else byVenue.set(s.venue.id, { venue: s.venue, spaces: [s], distanceKm: s.distanceKm });
    }
    // Galería del local = fotos de sus espacios, deduplicadas (varios espacios pueden
    // compartir la misma foto del ambiente).
    return Array.from(byVenue.values()).map((v) => {
      const seen = new Set<string>();
      const photos = v.spaces
        .flatMap((s) => s.photos ?? [])
        .filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)));
      return { ...v, photos };
    });
  }, [spaces]);

  const markers: MapMarker[] = venues.map((v) => {
    const cheapest = Math.min(...v.spaces.map((s) => Number(s.basePriceHour)));
    return {
      id: v.venue.id,
      lat: Number(v.venue.lat),
      lng: Number(v.venue.lng),
      label: v.spaces.length > 1 ? `${formatPricePin(cheapest)}/h · ${v.spaces.length}` : `${formatPricePin(cheapest)}/h`,
      selected: v.venue.id === activeVenueId,
    };
  });

  const rentMutation = useMutation({
    mutationFn: (spaceId: string) =>
      rentalsApi.create({ spaceId, startDatetime: startIso, endDatetime: endIso }),
    onSuccess: () => {
      toast.success("¡Espacio reservado! Ya lo tenés en Mis alquileres.");
      queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
      router.push("/professional/rentals");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos reservar ese espacio.")),
  });

  const rangeLabel = `${minutesToLabel(when.startMinutes)}–${minutesToLabel(when.startMinutes + hours * 60)}`;

  return (
    <div className="-mx-4 -my-6 flex flex-col sm:-mx-6 lg:-mx-8">
      <div className="sticky top-14 z-20 border-b border-border bg-background/95 px-4 py-3 backdrop-blur sm:px-6 lg:top-0 lg:px-8">
        <div className="mx-auto w-full max-w-6xl space-y-3">
          <WhenPicker value={when} onChange={setWhen} />

          {/* Rubro primero: es el filtro que más recorta (un barbero no quiere ver camillas). */}
          <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <FilterChip active={!categoryId} onClick={() => pickCategory(undefined)}>
              Todos los rubros
            </FilterChip>
            {(categoriesQuery.data ?? []).map((c) => (
              <FilterChip key={c.id} active={categoryId === c.id} onClick={() => pickCategory(c.id)}>
                {c.name}
              </FilterChip>
            ))}
          </div>

          <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {RADIUS_OPTIONS.map((r) => (
              <FilterChip key={r} active={radiusKm === r} onClick={() => setRadiusKm(r)}>
                {r} km
              </FilterChip>
            ))}
            <Button variant="ghost" size="sm" className="ml-auto shrink-0 gap-1.5" onClick={requestGeo}>
              <LocateFixed className={cn("size-3.5", geoStatus === "ready" && "text-primary")} />
              {geoStatus === "ready" ? "Tu ubicación" : "Activar ubicación"}
            </Button>
          </div>

          <p className="text-[13px] text-muted-foreground">
            {searchQuery.isLoading
              ? "Buscando espacios libres…"
              : `${spaces.length} ${spaces.length === 1 ? "espacio libre" : "espacios libres"} · ${rangeLabel} (${hours} h)`}
          </p>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 py-4 sm:px-6 lg:px-8">
        <div className={cn("stagger min-w-0 flex-1 space-y-4", view === "map" && "hidden lg:block")}>
          {searchQuery.isLoading ? (
            <ListSkeleton count={4} />
          ) : searchQuery.isError ? (
            <EmptyState
              icon={Building2}
              title="No pudimos cargar los espacios"
              description={apiErrorMessage(searchQuery.error)}
              action={<Button variant="outline" onClick={() => searchQuery.refetch()}>Reintentar</Button>}
            />
          ) : venues.length === 0 ? (
            <EmptyState
              mood="busca"
              title="No hay espacios libres en ese horario"
              description="Probá otro día u horario, o ampliá el radio de búsqueda."
              action={
                radiusKm < 50 ? (
                  <Button variant="outline" onClick={() => setRadiusKm(50)}>
                    Ampliar a 50 km
                  </Button>
                ) : null
              }
            />
          ) : (
            venues.map((v) => (
              <section
                key={v.venue.id}
                onMouseEnter={() => setActiveVenueId(v.venue.id)}
                onMouseLeave={() => setActiveVenueId(null)}
                className={cn(
                  "interactive overflow-hidden rounded-2xl border bg-card",
                  v.venue.id === activeVenueId
                    ? "border-primary/50 shadow-card-hover"
                    : "border-border shadow-card hover:shadow-card-hover",
                )}
              >
                {v.photos.length > 0 ? (
                  <PhotoCarousel photos={v.photos} alt={`Fotos de ${v.venue.name}`} aspect="aspect-[16/9]" />
                ) : null}

                <header className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold leading-tight">{v.venue.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-muted-foreground">
                      <MapPin className="size-3.5 shrink-0" />
                      {v.venue.address}
                      {v.distanceKm !== null ? ` · ${v.distanceKm.toFixed(1)} km` : ""}
                    </p>
                  </div>
                  {v.spaces.length > 1 ? (
                    <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                      {v.spaces.length} espacios
                    </span>
                  ) : null}
                </header>

                <ul className="divide-y divide-border border-t border-border">
                  {v.spaces.map((s) => (
                    <li key={s.spaceId} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium">{s.spaceName}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted-foreground">
                          <Clock className="size-3" />
                          {spaceTypeLabels[s.spaceType] ?? s.spaceType} · {formatMoney(s.basePriceHour)}/h
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right">
                          <p className="text-[15px] font-semibold leading-none">
                            {formatMoney(Number(s.basePriceHour) * hours)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">total {hours} h</p>
                        </div>
                        <Button
                          size="sm"
                          className="rounded-xl"
                          disabled={rentMutation.isPending}
                          onClick={() => rentMutation.mutate(s.spaceId)}
                        >
                          {rentMutation.isPending && rentMutation.variables === s.spaceId ? <Spinner /> : null}
                          Reservar
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>

        <div
          className={cn(
            "lg:sticky lg:top-24 lg:block lg:h-[calc(100vh-8rem)] lg:w-[46%] lg:shrink-0",
            view === "map" ? "fixed inset-x-0 bottom-0 top-[14rem] z-10 lg:static lg:inset-auto" : "hidden",
          )}
        >
          <div className="h-full overflow-hidden lg:rounded-2xl lg:border lg:border-border lg:shadow-card">
            {showMap ? (
              <DynamicMap
                markers={markers}
                userLocation={geoStatus === "ready" ? coords : undefined}
                onMarkerClick={setActiveVenueId}
              />
            ) : null}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setView((v) => (v === "list" ? "map" : "list"))}
        className="fixed bottom-24 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background shadow-float transition-transform active:scale-95 lg:hidden"
      >
        {view === "list" ? (
          <>
            <MapIcon className="size-4" /> Mapa
          </>
        ) : (
          <>
            <List className="size-4" /> Lista
          </>
        )}
      </button>
    </div>
  );
}
