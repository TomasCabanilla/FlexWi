"use client";

import { Check, ImageOff, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { MAX_SPACE_PHOTOS } from "@/lib/api/venues";
import { spaceTypeLabels } from "@/lib/status-meta";
import type { Category, SpaceType } from "@/lib/api/types";
import { cn } from "@/lib/utils";

/** Estado de un espacio mientras se lo está cargando (todo string, como en los inputs). */
export interface SpaceDraft {
  key: string;
  name: string;
  spaceType: SpaceType;
  basePriceHour: string;
  capacity: string;
  autoApprove: boolean;
  categoryIds: string[];
  amenities: string[];
  photos: string[];
}

export function emptySpace(): SpaceDraft {
  return {
    key: Math.random().toString(36).slice(2),
    name: "",
    spaceType: "CHAIR",
    basePriceHour: "",
    capacity: "1",
    autoApprove: true,
    categoryIds: [],
    amenities: [],
    photos: [],
  };
}

/** Lo que casi todo local ofrece: se togglean con un toque en vez de tipear. */
const COMMON_AMENITIES = [
  "Wi-Fi",
  "Aire acondicionado",
  "Baño privado",
  "Estacionamiento",
  "Recepción",
  "Lavabo",
  "Esterilizador",
  "Vestuario",
  "Música",
  "Accesible",
];

/** Fotos de muestra para probar rápido sin tener que buscar URLs a mano. */
const SAMPLE_PHOTOS = [
  "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?w=800",
  "https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?w=800",
  "https://images.unsplash.com/photo-1600948836101-f9ffda59d250?w=800",
  "https://images.unsplash.com/photo-1562322140-8baeececf3df?w=800",
  "https://images.unsplash.com/photo-1580618672591-eb180b1a973f?w=800",
  "https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?w=800",
];

export function Chip({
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
      aria-pressed={active}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors active:scale-95",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {active ? <Check className="size-3.5" /> : null}
      {children}
    </button>
  );
}

export function SpaceEditor({
  space,
  categories,
  index,
  canRemove,
  onChange,
  onRemove,
}: {
  space: SpaceDraft;
  categories: Category[];
  index: number;
  canRemove: boolean;
  onChange: (patch: Partial<SpaceDraft>) => void;
  onRemove: () => void;
}) {
  const [photoUrl, setPhotoUrl] = useState("");
  const [customAmenity, setCustomAmenity] = useState("");
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  function addPhoto(url: string) {
    const clean = url.trim();
    if (!clean || space.photos.length >= MAX_SPACE_PHOTOS) return;
    if (!/^https?:\/\//i.test(clean)) return;
    if (space.photos.includes(clean)) return;
    onChange({ photos: [...space.photos, clean] });
    setPhotoUrl("");
  }

  function addCustomAmenity() {
    const clean = customAmenity.trim();
    if (!clean) return;
    if (space.amenities.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      setCustomAmenity("");
      return;
    }
    onChange({ amenities: [...space.amenities, clean] });
    setCustomAmenity("");
  }

  const urlIsValid = photoUrl.trim() === "" || /^https?:\/\//i.test(photoUrl.trim());

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">
          {space.name.trim() || `Espacio ${index + 1}`}
        </h3>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Quitar espacio ${index + 1}`}
            className="flex size-10 items-center justify-center rounded-lg text-destructive transition-colors hover:bg-destructive/10"
          >
            <Trash2 className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="space-y-4">
        <FormField label="¿Qué alquilás?" htmlFor={`name-${space.key}`}>
          <Input
            id={`name-${space.key}`}
            value={space.name}
            placeholder="Ej: Sillón 1, Camilla del fondo"
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </FormField>

        <div>
          <p className="mb-2 text-sm font-medium">Tipo</p>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
            {Object.entries(spaceTypeLabels).map(([value, label]) => (
              <Chip
                key={value}
                active={space.spaceType === value}
                onClick={() => onChange({ spaceType: value as SpaceType })}
              >
                {label}
              </Chip>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Precio por hora" htmlFor={`price-${space.key}`}>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">
                $
              </span>
              <Input
                id={`price-${space.key}`}
                inputMode="decimal"
                value={space.basePriceHour}
                placeholder="1500"
                className="pl-7"
                onChange={(e) => onChange({ basePriceHour: e.target.value })}
              />
            </div>
          </FormField>
          <FormField label="Capacidad" htmlFor={`cap-${space.key}`}>
            <Input
              id={`cap-${space.key}`}
              type="number"
              min={1}
              max={50}
              value={space.capacity}
              onChange={(e) => onChange({ capacity: e.target.value })}
            />
          </FormField>
        </div>

        {/* Rubros: multi-selección. Antes solo dejaba elegir uno. */}
        <div>
          <p className="text-sm font-medium">¿Para qué rubros sirve?</p>
          <p className="mb-2 text-[12px] text-muted-foreground">
            Elegí todos los que apliquen. Si no marcás ninguno, lo ve cualquier profesional.
          </p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip
                key={c.id}
                active={space.categoryIds.includes(c.id)}
                onClick={() => onChange({ categoryIds: toggle(space.categoryIds, c.id) })}
              >
                {c.name}
              </Chip>
            ))}
          </div>
        </div>

        {/* Características: presets + texto libre, también múltiples. */}
        <div>
          <p className="text-sm font-medium">Características</p>
          <p className="mb-2 text-[12px] text-muted-foreground">
            Lo que el profesional se encuentra al llegar.
          </p>
          <div className="flex flex-wrap gap-2">
            {COMMON_AMENITIES.map((a) => (
              <Chip
                key={a}
                active={space.amenities.includes(a)}
                onClick={() => onChange({ amenities: toggle(space.amenities, a) })}
              >
                {a}
              </Chip>
            ))}
          </div>

          {/* Las que agregó a mano y no están en la lista de presets */}
          {space.amenities.filter((a) => !COMMON_AMENITIES.includes(a)).length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {space.amenities
                .filter((a) => !COMMON_AMENITIES.includes(a))
                .map((a) => (
                  <span
                    key={a}
                    className="flex h-9 items-center gap-1 rounded-full border border-primary bg-primary px-3 text-[13px] font-medium text-primary-foreground"
                  >
                    {a}
                    <button
                      type="button"
                      aria-label={`Quitar ${a}`}
                      onClick={() => onChange({ amenities: space.amenities.filter((x) => x !== a) })}
                      className="ml-0.5 flex size-5 items-center justify-center rounded-full hover:bg-white/20"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
            </div>
          ) : null}

          <div className="mt-2 flex gap-2">
            <Input
              value={customAmenity}
              placeholder="Agregar otra…"
              onChange={(e) => setCustomAmenity(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomAmenity();
                }
              }}
            />
            <button
              type="button"
              onClick={addCustomAmenity}
              disabled={!customAmenity.trim()}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium transition-colors hover:bg-muted disabled:opacity-40"
            >
              <Plus className="size-3.5" /> Agregar
            </button>
          </div>
        </div>

        {/* Fotos */}
        <div>
          <p className="text-sm font-medium">
            Fotos <span className="font-normal text-muted-foreground">({space.photos.length}/{MAX_SPACE_PHOTOS})</span>
          </p>
          <p className="mb-2 text-[12px] text-muted-foreground">
            La primera es la portada — es la que ve el profesional en la búsqueda.
          </p>

          {space.photos.length > 0 ? (
            <div className="mb-2 grid grid-cols-3 gap-2">
              {space.photos.map((url, i) => (
                <div key={url} className="relative overflow-hidden rounded-xl border border-border">
                  {broken[url] ? (
                    <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 bg-muted text-muted-foreground">
                      <ImageOff className="size-4" />
                      <span className="text-[10px]">No carga</span>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt={`Foto ${i + 1}`}
                      className="aspect-[4/3] w-full object-cover"
                      onError={() => setBroken((b) => ({ ...b, [url]: true }))}
                    />
                  )}
                  {i === 0 ? (
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-foreground/85 px-2 py-0.5 text-[10px] font-semibold text-background">
                      Portada
                    </span>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Quitar foto ${i + 1}`}
                    onClick={() => onChange({ photos: space.photos.filter((p) => p !== url) })}
                    className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-full bg-background/90 text-destructive shadow-card transition-transform active:scale-90"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {space.photos.length < MAX_SPACE_PHOTOS ? (
            <>
              <div className="flex gap-2">
                <Input
                  value={photoUrl}
                  placeholder="Pegá el link de una foto"
                  inputMode="url"
                  aria-invalid={!urlIsValid}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addPhoto(photoUrl);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => addPhoto(photoUrl)}
                  disabled={!photoUrl.trim() || !urlIsValid}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium transition-colors hover:bg-muted disabled:opacity-40"
                >
                  <Plus className="size-3.5" /> Sumar
                </button>
              </div>
              {!urlIsValid ? (
                <p className="mt-1 text-[12px] font-medium text-destructive">
                  El link tiene que empezar con http:// o https://
                </p>
              ) : null}

              <details className="mt-2 rounded-xl border border-dashed border-border p-3">
                <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-primary">
                  <Sparkles className="size-3.5" /> Usar una foto de ejemplo
                </summary>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {SAMPLE_PHOTOS.filter((p) => !space.photos.includes(p)).map((url) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => addPhoto(url)}
                      className="overflow-hidden rounded-lg border border-border transition-transform active:scale-95"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
                    </button>
                  ))}
                </div>
              </details>
            </>
          ) : null}
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-border p-3">
          <input
            type="checkbox"
            checked={space.autoApprove}
            onChange={(e) => onChange({ autoApprove: e.target.checked })}
            className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
          />
          <span>
            <span className="block text-[14px] font-medium">Reserva instantánea</span>
            <span className="block text-[12px] text-muted-foreground">
              El profesional reserva sin esperar tu confirmación. Recomendado: se alquila mucho más.
            </span>
          </span>
        </label>
      </div>
    </div>
  );
}
