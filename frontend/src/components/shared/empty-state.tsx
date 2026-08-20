import type { LucideIcon } from "lucide-react";
import { Flexi, type FlexiMood } from "@/components/brand/flexi";
import { cn } from "@/lib/utils";

/**
 * Estado vacío. Por defecto aparece Flexi durmiendo: un vacío es lo más frustrante de una
 * app nueva, y la mascota lo vuelve una pausa y no un error. `mood="busca"` para cuando sí
 * se buscó y no hubo resultados — es una situación distinta y conviene que se note.
 *
 * `icon` sigue soportado para las pantallas que quieren el ícono de su dominio.
 */
export function EmptyState({
  icon: Icon,
  mood = "duerme",
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  mood?: FlexiMood | "none";
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center",
        className,
      )}
    >
      {Icon ? (
        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-6" />
        </div>
      ) : mood !== "none" ? (
        // Atenuado a propósito: acompaña, no compite con el mensaje ni con el botón.
        <Flexi mood={mood} className="h-16 w-auto text-primary/35" />
      ) : null}
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
