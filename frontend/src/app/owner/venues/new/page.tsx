"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, CalendarClock, Check, LayoutGrid, LocateFixed, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Flexi } from "@/components/brand/flexi";
import {
  ScheduleEditor,
  defaultSchedule,
  describeSchedule,
  openSlots,
} from "@/components/owner/schedule-editor";
import { SpaceEditor, emptySpace, type SpaceDraft } from "@/components/owner/space-editor";
import { FormField } from "@/components/shared/form-field";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { catalogApi } from "@/lib/api/catalog";
import { venuesApi, type WeeklySlotInput } from "@/lib/api/venues";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const STEPS = [
  { title: "El local", hint: "Dónde queda y cómo es", icon: Building2 },
  { title: "Qué alquilás", hint: "Espacios, precio y fotos", icon: LayoutGrid },
  { title: "Horarios", hint: "Cuándo está disponible", icon: CalendarClock },
] as const;

export default function NewVenuePage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Córdoba");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [locating, setLocating] = useState(false);

  const [spaces, setSpaces] = useState<SpaceDraft[]>([emptySpace()]);
  const [schedule, setSchedule] = useState<WeeklySlotInput[]>(defaultSchedule());

  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  const mutation = useMutation({
    mutationFn: () =>
      venuesApi.createFull({
        name: name.trim(),
        description: description.trim() || undefined,
        address: address.trim(),
        city: city.trim(),
        lat: Number(lat),
        lng: Number(lng),
        // El horario se define una vez y se aplica a todos los espacios: es el caso real de
        // un local (abre y cierra entero). Después se puede afinar espacio por espacio.
        spaces: spaces.map((s) => ({
          name: s.name.trim(),
          spaceType: s.spaceType,
          basePriceHour: normalizeMoney(s.basePriceHour),
          capacity: Number(s.capacity) || 1,
          autoApprove: s.autoApprove,
          photos: s.photos,
          amenities: s.amenities,
          categoryIds: s.categoryIds,
          availability: openSlots(schedule),
        })),
      }),
    onSuccess: (venue) => {
      toast.success("¡Local publicado! Ya puede recibir reservas.");
      queryClient.invalidateQueries({ queryKey: ["venues", "mine"] });
      router.push(`/owner/venues/${venue.id}`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos publicar el local.")),
  });

  function useMyLocation() {
    if (!navigator.geolocation) {
      toast.error("Tu navegador no permite compartir la ubicación.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setLocating(false);
        toast.success("Ubicación tomada");
      },
      () => {
        setLocating(false);
        toast.error("No pudimos obtener tu ubicación. Cargala a mano.");
      },
    );
  }

  // ---- validación por paso: el botón dice qué falta en vez de fallar al final ----
  const stepErrors: string[] = [];
  if (step === 0) {
    if (!name.trim()) stepErrors.push("Ponele un nombre al local");
    if (!address.trim()) stepErrors.push("Falta la dirección");
    if (!city.trim()) stepErrors.push("Falta la ciudad");
    if (!isCoord(lat, -90, 90) || !isCoord(lng, -180, 180)) stepErrors.push("Falta la ubicación en el mapa");
  }
  if (step === 1) {
    spaces.forEach((s, i) => {
      const label = s.name.trim() || `Espacio ${i + 1}`;
      if (!s.name.trim()) stepErrors.push(`Ponele nombre al espacio ${i + 1}`);
      if (!normalizeMoney(s.basePriceHour)) stepErrors.push(`Falta el precio por hora de ${label}`);
    });
  }
  if (step === 2) {
    if (openSlots(schedule).length === 0) stepErrors.push("Dejá abierto al menos un día");
    if (schedule.some((s) => s.isAvailable && s.closeTime <= s.openTime)) {
      stepErrors.push("Hay un día con el cierre antes de la apertura");
    }
  }
  const canAdvance = stepErrors.length === 0;
  const isLast = step === STEPS.length - 1;

  function next() {
    if (!canAdvance) {
      setTouched(true);
      return;
    }
    setTouched(false);
    if (isLast) mutation.mutate();
    else setStep((s) => s + 1);
  }

  return (
    <div className="-mx-4 -my-6 flex min-h-screen flex-col sm:-mx-6 lg:-mx-8">
      {/* Cabecera con progreso: siempre se ve en qué paso está y cuánto falta */}
      <header className="sticky top-14 z-20 border-b border-border bg-background/95 backdrop-blur lg:top-0">
        <div className="mx-auto w-full max-w-2xl px-4 pb-3 pt-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            {step === 0 ? (
              <Link
                href="/owner/venues"
                aria-label="Volver a mis locales"
                className="-ml-2 flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
              >
                <ArrowLeft className="size-5" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                aria-label="Paso anterior"
                className="-ml-2 flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
              >
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold leading-tight">{STEPS[step].title}</p>
              <p className="truncate text-[12px] text-muted-foreground">{STEPS[step].hint}</p>
            </div>
            <span className="shrink-0 text-[12px] font-medium tabular-nums text-muted-foreground">
              {step + 1}/{STEPS.length}
            </span>
          </div>
          <div className="mt-2.5 flex gap-1.5" role="presentation">
            {STEPS.map((s, i) => (
              <span
                key={s.title}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors",
                  i <= step ? "bg-primary" : "bg-border",
                )}
              />
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-5 sm:px-6 lg:px-8">
        {step === 0 ? (
          <div className="space-y-4">
            <FormField label="Nombre del local" htmlFor="venue-name">
              <Input
                id="venue-name"
                value={name}
                placeholder="Ej: Estudio Güemes"
                onChange={(e) => setName(e.target.value)}
              />
            </FormField>

            <FormField label="Descripción (opcional)" htmlFor="venue-desc">
              <Textarea
                id="venue-desc"
                value={description}
                rows={3}
                maxLength={1000}
                placeholder="Contá cómo es el lugar: luz natural, barrio tranquilo, a una cuadra del subte…"
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>

            <FormField label="Dirección" htmlFor="venue-address">
              <Input
                id="venue-address"
                value={address}
                placeholder="Av. Colón 1234"
                onChange={(e) => setAddress(e.target.value)}
              />
            </FormField>

            <FormField label="Ciudad" htmlFor="venue-city">
              <Input id="venue-city" value={city} onChange={(e) => setCity(e.target.value)} />
            </FormField>

            <div>
              <p className="text-sm font-medium">Ubicación en el mapa</p>
              <p className="mb-2 text-[12px] text-muted-foreground">
                Es lo que usamos para mostrarte a los profesionales que buscan cerca.
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={useMyLocation}
                disabled={locating}
              >
                {locating ? <Spinner /> : <LocateFixed className="size-4" />}
                {lat && lng ? "Volver a tomar mi ubicación" : "Usar mi ubicación actual"}
              </Button>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Input
                  inputMode="decimal"
                  placeholder="Latitud"
                  aria-label="Latitud"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
                <Input
                  inputMode="decimal"
                  placeholder="Longitud"
                  aria-label="Longitud"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </div>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-3">
            {spaces.map((s, i) => (
              <SpaceEditor
                key={s.key}
                space={s}
                index={i}
                canRemove={spaces.length > 1}
                categories={categoriesQuery.data ?? []}
                onChange={(patch) =>
                  setSpaces((prev) => prev.map((x) => (x.key === s.key ? { ...x, ...patch } : x)))
                }
                onRemove={() => setSpaces((prev) => prev.filter((x) => x.key !== s.key))}
              />
            ))}
            <button
              type="button"
              onClick={() => setSpaces((prev) => [...prev, emptySpace()])}
              className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border text-[14px] font-medium text-primary transition-colors hover:bg-muted"
            >
              <Plus className="size-4" /> Agregar otro espacio
            </button>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px] text-muted-foreground">
              Este horario se aplica a{" "}
              <span className="font-medium text-foreground">
                {spaces.length === 1 ? "tu espacio" : `los ${spaces.length} espacios`}
              </span>
              . Después podés ajustar cada uno por separado.
            </p>

            <ScheduleEditor slots={schedule} onChange={setSchedule} />

            {/* Resumen final: qué se va a publicar exactamente */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
              <div className="flex items-center gap-2.5">
                <Flexi mood="festeja" className="h-9 w-auto shrink-0 text-primary" />
                <p className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Vas a publicar
                </p>
              </div>
              <p className="mt-1.5 text-[15px] font-semibold">{name.trim() || "Tu local"}</p>
              <p className="text-[13px] text-muted-foreground">
                {address.trim()}
                {city.trim() ? `, ${city.trim()}` : ""}
              </p>
              <p className="mt-1 text-[13px] text-muted-foreground">{describeSchedule(schedule)}</p>
              <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
                {spaces.map((s, i) => (
                  <li key={s.key} className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate">{s.name.trim() || `Espacio ${i + 1}`}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {normalizeMoney(s.basePriceHour)
                        ? `${formatMoney(normalizeMoney(s.basePriceHour))}/h`
                        : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}

        {touched && stepErrors.length > 0 ? (
          <div className="mt-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3.5">
            <p className="text-[13px] font-semibold text-destructive">Falta completar:</p>
            <ul className="mt-1 space-y-0.5">
              {stepErrors.map((e) => (
                <li key={e} className="text-[13px] text-destructive">
                  · {e}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Barra de acción fija: el botón principal siempre al alcance del pulgar */}
      <div className="sticky bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto w-full max-w-2xl px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8">
          <Button
            size="lg"
            className="w-full"
            onClick={next}
            disabled={mutation.isPending}
            aria-describedby={touched && !canAdvance ? "step-errors" : undefined}
          >
            {mutation.isPending ? <Spinner /> : null}
            {isLast ? (
              <>
                <Check className="size-4" /> Publicar local
              </>
            ) : (
              "Continuar"
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "1500", "1500,50" y "1.500,50" → "1500.00". Devuelve "" si no es un monto usable. */
function normalizeMoney(raw: string): string {
  const cleaned = raw.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(cleaned)) return "";
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return "";
  return value.toFixed(2);
}

function isCoord(raw: string, min: number, max: number): boolean {
  const n = Number(raw.trim());
  return raw.trim() !== "" && Number.isFinite(n) && n >= min && n <= max;
}
