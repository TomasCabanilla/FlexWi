import { Loader2 } from "lucide-react";
import { Flexi } from "@/components/brand/flexi";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} />;
}

/**
 * Carga de pantalla completa. Usa a Flexi en vez de un spinner genérico: es el momento en
 * que el usuario mira una pantalla vacía, así que es donde la marca cuesta menos y suma más.
 */
export function PageSpinner() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24">
      <Flexi mood="piensa" className="h-12 w-auto animate-pulse text-primary/45" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

export function CardSkeletonGrid({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-32 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function ListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="shimmer h-20 w-full rounded-2xl" />
      ))}
    </div>
  );
}
