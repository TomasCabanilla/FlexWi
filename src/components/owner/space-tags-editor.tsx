"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/owner/space-editor";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { catalogApi } from "@/lib/api/catalog";
import { spacesApi, type OwnerSpace } from "@/lib/api/venues";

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

/**
 * Rubros y características de un espacio ya creado. Ambos se mandan como estado final
 * (reemplazo total), así el dueño ve lo que va a quedar en vez de encadenar altas y bajas.
 */
export function SpaceTagsEditor({ space, venueId }: { space: OwnerSpace; venueId: string }) {
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    setCategoryIds(space.categories.map((c) => c.category.id));
    setAmenities(space.amenities.map((a) => a.name));
  }, [space]);

  const mutation = useMutation({
    mutationFn: () => spacesApi.update(space.id, { categoryIds, amenities }),
    onSuccess: () => {
      toast.success("Guardado");
      queryClient.invalidateQueries({ queryKey: ["venue", venueId, "spaces"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar los cambios.")),
  });

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  function addCustom() {
    const clean = custom.trim();
    if (!clean) return;
    if (!amenities.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      setAmenities((prev) => [...prev, clean]);
    }
    setCustom("");
  }

  const dirty =
    JSON.stringify([...categoryIds].sort()) !==
      JSON.stringify(space.categories.map((c) => c.category.id).sort()) ||
    JSON.stringify([...amenities].sort()) !== JSON.stringify(space.amenities.map((a) => a.name).sort());

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium">Rubros habilitados</p>
        <p className="mb-2 text-[12px] text-muted-foreground">
          Solo estos profesionales lo ven al filtrar. Sin ninguno marcado, lo ve cualquiera.
        </p>
        {categoriesQuery.isLoading ? (
          <Spinner />
        ) : (
          <div className="flex flex-wrap gap-2">
            {(categoriesQuery.data ?? []).map((c) => (
              <Chip
                key={c.id}
                active={categoryIds.includes(c.id)}
                onClick={() => setCategoryIds((prev) => toggle(prev, c.id))}
              >
                {c.name}
              </Chip>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Características</p>
        <div className="flex flex-wrap gap-2">
          {COMMON_AMENITIES.map((a) => (
            <Chip key={a} active={amenities.includes(a)} onClick={() => setAmenities((prev) => toggle(prev, a))}>
              {a}
            </Chip>
          ))}
        </div>

        {amenities.filter((a) => !COMMON_AMENITIES.includes(a)).length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {amenities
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
                    onClick={() => setAmenities((prev) => prev.filter((x) => x !== a))}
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
            value={custom}
            placeholder="Agregar otra…"
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              }
            }}
          />
          <button
            type="button"
            onClick={addCustom}
            disabled={!custom.trim()}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium transition-colors hover:bg-muted disabled:opacity-40"
          >
            <Plus className="size-3.5" /> Agregar
          </button>
        </div>
      </div>

      <Button
        className="w-full sm:w-auto"
        disabled={!dirty || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? <Spinner /> : null}
        {dirty ? "Guardar cambios" : "Sin cambios"}
      </Button>
    </div>
  );
}
