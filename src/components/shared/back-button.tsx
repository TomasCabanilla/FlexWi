"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Volver atrás, siempre visible.
 *
 * Usa el historial real en vez de una ruta fija: si entraste al perfil de un profesional
 * desde el mapa con filtros puestos, un `href` fijo te devolvía a la pantalla en blanco y
 * perdías la búsqueda. `fallbackHref` cubre el caso de entrar directo por link o pestaña
 * nueva, donde no hay historial al que volver.
 */
export function BackButton({
  fallbackHref,
  label,
  className,
}: {
  fallbackHref: string;
  /** Si se pasa, se muestra el texto al lado de la flecha. */
  label?: string;
  className?: string;
}) {
  const router = useRouter();

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={goBack}
      aria-label={label ? undefined : "Volver"}
      className={cn(
        "-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        !label && "size-10 justify-center px-0",
        className,
      )}
    >
      <ArrowLeft className="size-5 shrink-0" />
      {label}
    </button>
  );
}
