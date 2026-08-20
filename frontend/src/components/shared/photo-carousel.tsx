"use client";

import { ImageOff } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Carrusel de fotos con scroll-snap nativo (sin librería): se desliza con el dedo en mobile
 * y con trackpad en desktop, y los puntitos reflejan la foto visible. Estilo Airbnb.
 */
export function PhotoCarousel({
  photos,
  alt,
  className,
  aspect = "aspect-[16/10]",
}: {
  photos: { id: string; url: string }[];
  alt: string;
  className?: string;
  aspect?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [broken, setBroken] = useState<Set<string>>(new Set());

  const usable = photos.filter((p) => !broken.has(p.id));

  if (usable.length === 0) {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", aspect, className)}>
        <ImageOff className="size-6" />
      </div>
    );
  }

  function onScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  return (
    <div className={cn("group/carousel relative overflow-hidden", className)}>
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className={cn("no-scrollbar flex snap-x snap-mandatory overflow-x-auto", aspect)}
      >
        {usable.map((p, i) => (
          // La portada carga siempre; el resto sólo si el usuario desliza (ahorra datos en mobile).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={p.id}
            src={p.url}
            alt={alt}
            loading={i === 0 ? "eager" : "lazy"}
            decoding="async"
            draggable={false}
            onError={() => setBroken((prev) => new Set(prev).add(p.id))}
            className="h-full w-full shrink-0 snap-center object-cover transition-transform duration-500 group-hover/carousel:scale-[1.03]"
          />
        ))}
      </div>

      {usable.length > 1 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
          {usable.map((p, i) => (
            <span
              key={p.id}
              className={cn(
                "size-1.5 rounded-full bg-white transition-all duration-200",
                i === index ? "opacity-100" : "opacity-50",
              )}
              style={{ boxShadow: "0 0 3px rgba(0,0,0,.4)" }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
