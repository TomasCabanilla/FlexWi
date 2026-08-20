"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export type { MapMarker } from "./map-view";

/** Leaflet toca `window` al importarse, así que el mapa solo puede renderizar en el cliente. */
export const DynamicMap = dynamic(() => import("./map-view").then((m) => m.MapView), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});
