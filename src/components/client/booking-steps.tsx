import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Los tres pasos de una reserva, para que el cliente entienda por qué su turno dice
 * "Solicitado" y no "Confirmado".
 *
 * En FlexWi el profesional no tiene local fijo: alquila el espacio por bloque. Por eso
 * primero se pide el horario, después el profesional elige dónde, y recién ahí se confirma.
 * Sin este contexto "Solicitado" se lee como si la reserva no hubiera funcionado.
 */
const STEPS = [
  { key: "REQUESTED", label: "Pediste el turno" },
  { key: "LOCATION_PROPOSED", label: "Te proponen el lugar" },
  { key: "CONFIRMED", label: "Confirmado" },
] as const;

export function BookingSteps({
  current,
}: {
  current: "REQUESTED" | "LOCATION_PROPOSED" | "CONFIRMED";
}) {
  const index = STEPS.findIndex((s) => s.key === current);

  return (
    <ol className="flex items-start gap-1.5">
      {STEPS.map((step, i) => {
        const done = i < index;
        const active = i === index;
        return (
          <li key={step.key} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span
              className={cn(
                "h-1 rounded-full transition-colors",
                done || active ? "bg-primary" : "bg-border",
              )}
            />
            <span
              className={cn(
                "flex items-start gap-1 text-[11px] leading-tight",
                active ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {done ? <Check className="mt-px size-3 shrink-0 text-primary" /> : null}
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
