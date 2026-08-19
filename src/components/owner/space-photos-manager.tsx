"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { MAX_SPACE_PHOTOS, spacesApi } from "@/lib/api/venues";

/**
 * Fotos del espacio (hasta 3). Se cargan por URL: las fotos son públicas por diseño (las ve
 * cualquier profesional buscando dónde alquilar), a diferencia de los documentos de KYC que
 * van a storage privado con URL firmada.
 */
export function SpacePhotosManager({ spaceId }: { spaceId: string }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");

  const photosQuery = useQuery({
    queryKey: ["space", spaceId, "photos"],
    queryFn: () => spacesApi.listPhotos(spaceId),
  });

  const photos = photosQuery.data ?? [];
  const atLimit = photos.length >= MAX_SPACE_PHOTOS;

  const addMutation = useMutation({
    mutationFn: () => spacesApi.addPhoto(spaceId, url.trim()),
    onSuccess: () => {
      setUrl("");
      toast.success("Foto agregada");
      queryClient.invalidateQueries({ queryKey: ["space", spaceId, "photos"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos agregar la foto.")),
  });

  const removeMutation = useMutation({
    mutationFn: (photoId: string) => spacesApi.removePhoto(spaceId, photoId),
    onSuccess: () => {
      toast.success("Foto eliminada");
      queryClient.invalidateQueries({ queryKey: ["space", spaceId, "photos"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="space-y-4">
      {photosQuery.isLoading ? (
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : photos.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <div key={p.id} className="group relative overflow-hidden rounded-xl border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="Foto del espacio" className="aspect-[4/3] w-full object-cover" />
              {p.isPrimary ? (
                <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full bg-foreground/85 px-2 py-0.5 text-[10px] font-semibold text-background">
                  <Star className="size-2.5 fill-current" /> Portada
                </span>
              ) : null}
              {/* Siempre visible: en mobile no hay hover, así que gatearlo con group-hover
                  dejaba el botón inalcanzable en el celular. */}
              <button
                type="button"
                aria-label="Eliminar foto"
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate(p.id)}
                className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-full bg-background/90 text-destructive shadow-card backdrop-blur-sm transition-transform active:scale-90"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/30 py-8 text-center">
          <ImagePlus className="size-6 text-muted-foreground" />
          <p className="text-[13px] font-medium">Todavía no cargaste fotos</p>
          <p className="max-w-xs text-[12px] text-muted-foreground">
            Los profesionales eligen mucho más rápido cuando ven el espacio.
          </p>
        </div>
      )}

      <div className="flex gap-2">
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Pegá el link de una foto (https://…)"
          disabled={atLimit}
        />
        <Button
          className="shrink-0 rounded-xl"
          disabled={atLimit || !url.trim() || addMutation.isPending}
          onClick={() => addMutation.mutate()}
        >
          {addMutation.isPending ? <Spinner /> : <ImagePlus className="size-4" />}
          Agregar
        </Button>
      </div>
      <p className="text-[12px] text-muted-foreground">
        {atLimit
          ? `Llegaste al máximo de ${MAX_SPACE_PHOTOS} fotos. Borrá una para subir otra.`
          : `Podés cargar hasta ${MAX_SPACE_PHOTOS} fotos. La primera se usa como portada.`}
      </p>
    </div>
  );
}
