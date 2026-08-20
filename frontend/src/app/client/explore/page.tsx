"use client";

import { useQuery } from "@tanstack/react-query";
import { List, LocateFixed, Map as MapIcon, Search, SlidersHorizontal, Compass } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProfessionalCard } from "@/components/client/professional-card";
import { DynamicMap, type MapMarker } from "@/components/map/dynamic-map";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { catalogApi } from "@/lib/api/catalog";
import { formatPricePin } from "@/lib/format";
import { professionalsApi } from "@/lib/api/professionals";
import { useGeolocation } from "@/lib/use-geolocation";
import { useIsDesktop } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

const RADIUS_OPTIONS = [5, 10, 25, 50];

export default function ExplorePage() {
  return (
    <Suspense fallback={<ListSkeleton count={4} />}>
      <ExploreContent />
    </Suspense>
  );
}

function ExploreContent() {
  const searchParams = useSearchParams();
  const { status: geoStatus, coords, request: requestGeo } = useGeolocation();
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [radiusKm, setRadiusKm] = useState(25);
  const [view, setView] = useState<"list" | "map">("list");
  const [activeId, setActiveId] = useState<string | null>(null);
  const isDesktop = useIsDesktop();
  // Solo montamos el mapa cuando de verdad se ve: si nace dentro de un contenedor oculto,
  // Leaflet lo mide 0×0 y queda con un único tile mal posicionado.
  const showMap = isDesktop || view === "map";

  // Debounce simple: evita disparar una búsqueda por cada tecla.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  // Permite entrar ya filtrado desde los chips de rubro del home (/client/explore?categoria=barberia).
  const categorySlug = searchParams.get("categoria");
  useEffect(() => {
    if (!categorySlug || !categoriesQuery.data) return;
    const match = categoriesQuery.data.find((c) => c.slug === categorySlug);
    if (match) setCategoryId(match.id);
  }, [categorySlug, categoriesQuery.data]);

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

  const pros = searchQuery.data ?? [];

  const markers: MapMarker[] = pros.map((p) => ({
    id: p.id,
    lat: p.location.lat,
    lng: p.location.lng,
    label: p.priceFrom ? formatPricePin(p.priceFrom) : p.displayName.split(" ")[0],
    selected: p.id === activeId,
  }));

  return (
    <div className="-mx-4 -my-6 flex flex-col sm:-mx-6 lg:-mx-8">
      {/* Barra de búsqueda sticky: lo primero que ve el usuario, siempre a mano. */}
      <div className="sticky top-14 z-20 border-b border-border bg-background/95 px-4 py-3 backdrop-blur sm:px-6 lg:top-0 lg:px-8">
        <div className="mx-auto w-full max-w-6xl space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscá un profesional o servicio"
                className="h-11 rounded-full pl-10"
              />
            </div>
            <Button
              variant="outline"
              size="icon"
              className="size-11 shrink-0 rounded-full"
              aria-label="Usar mi ubicación"
              onClick={requestGeo}
            >
              <LocateFixed className={cn("size-4", geoStatus === "ready" && "text-primary")} />
            </Button>
          </div>

          {/* Chips de rubro: scroll horizontal en mobile, como en Airbnb. */}
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <Chip active={!categoryId} onClick={() => setCategoryId(undefined)}>
              Todos
            </Chip>
            {(categoriesQuery.data ?? []).map((c) => (
              <Chip key={c.id} active={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
                {c.name}
              </Chip>
            ))}
            {/* El radio va en la misma fila scrolleable: en mobile es el filtro que más se
                toca (“no hay nadie cerca” → ampliar), así que no puede quedar escondido. */}
            <span className="flex shrink-0 items-center gap-1.5 sm:ml-auto">
              <span aria-hidden className="mx-1 h-5 w-px bg-border sm:hidden" />
              <SlidersHorizontal className="size-3.5 shrink-0 text-muted-foreground" />
              {RADIUS_OPTIONS.map((r) => (
                <Chip key={r} active={radiusKm === r} onClick={() => setRadiusKm(r)}>
                  {r} km
                </Chip>
              ))}
            </span>
          </div>

          <p className="text-[13px] text-muted-foreground">
            {searchQuery.isLoading
              ? "Buscando cerca tuyo…"
              : geoStatus === "denied"
                ? `${pros.length} profesionales · activá la ubicación para ver los más cercanos`
                : `${pros.length} profesionales a menos de ${radiusKm} km`}
          </p>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 py-4 sm:px-6 lg:px-8">
        {/* Lista: full en mobile (si view=list), mitad en desktop */}
        <div className={cn("stagger min-w-0 flex-1 space-y-3", view === "map" && "hidden lg:block")}>
          {searchQuery.isLoading ? (
            <ListSkeleton count={4} />
          ) : pros.length === 0 ? (
            <EmptyState
              mood="busca"
              title="No encontramos profesionales cerca"
              description="Probá ampliar el radio de búsqueda o sacar los filtros."
              action={
                <Button variant="outline" onClick={() => { setRadiusKm(50); setCategoryId(undefined); setQ(""); }}>
                  Ampliar a 50 km
                </Button>
              }
            />
          ) : (
            pros.map((p) => (
              <ProfessionalCard key={p.id} pro={p} selected={p.id === activeId} onHover={setActiveId} />
            ))
          )}
        </div>

        {/* Mapa: pantalla completa en mobile (si view=map), panel fijo en desktop */}
        <div
          className={cn(
            "lg:sticky lg:top-24 lg:block lg:h-[calc(100vh-8rem)] lg:w-[46%] lg:shrink-0",
            view === "map"
              ? "fixed inset-x-0 bottom-0 top-[13.5rem] z-10 lg:static lg:inset-auto"
              : "hidden",
          )}
        >
          <div className="h-full overflow-hidden lg:rounded-2xl lg:border lg:border-border lg:shadow-card">
            {showMap ? (
              <DynamicMap
                markers={markers}
                userLocation={geoStatus === "ready" ? coords : undefined}
                onMarkerClick={setActiveId}
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* Botón flotante para alternar lista/mapa — el patrón de Airbnb en mobile. */}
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

function Chip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium transition-colors active:scale-95",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
