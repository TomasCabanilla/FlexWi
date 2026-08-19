"use client";

import { BadgeCheck, MapPin, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { formatMoney, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DiscoveredProfessional } from "@/lib/api/types";

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

/**
 * Tarjeta de profesional en la búsqueda del cliente.
 *
 * Liderada por la foto del trabajo, no por un círculo con iniciales: en este rubro el
 * cliente elige mirando resultados. La portada es el gancho, el avatar da la cara, y el
 * precio y la distancia — que son las dos cosas que definen la decisión — van juntos y
 * con peso, en vez de perdidos entre metadatos del mismo tamaño.
 */
export function ProfessionalCard({
  pro,
  selected,
  onHover,
}: {
  pro: DiscoveredProfessional;
  selected?: boolean;
  onHover?: (id: string | null) => void;
}) {
  const [firstName, lastName] = pro.displayName.split(" ");
  const rating = Number(pro.averageRating);
  const [coverFailed, setCoverFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const showCover = !!pro.coverUrl && !coverFailed;

  return (
    <Link
      href={`/pro/${pro.slug}`}
      onMouseEnter={() => onHover?.(pro.id)}
      onMouseLeave={() => onHover?.(null)}
      className={cn(
        "interactive group block overflow-hidden rounded-2xl border bg-card",
        selected
          ? "border-primary/50 shadow-card-hover"
          : "border-border shadow-card hover:shadow-card-hover",
      )}
    >
      {showCover ? (
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pro.coverUrl as string}
            alt=""
            loading="lazy"
            onError={() => setCoverFailed(true)}
            className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
          {/* Degradé sólo abajo: deja respirar la foto y sostiene el precio sin una barra dura. */}
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/65 to-transparent"
          />
          {pro.priceFrom ? (
            <p className="absolute bottom-2.5 right-3 text-right text-white">
              <span className="block text-[11px] leading-none opacity-85">desde</span>
              <span className="t-num text-[17px] font-bold leading-tight">
                {formatMoney(pro.priceFrom)}
              </span>
            </p>
          ) : null}
          {pro.distanceKm !== null ? (
            <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[12px] font-semibold text-neutral-900 shadow-sm">
              <MapPin className="size-3" />
              {formatDistance(pro.distanceKm)}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-start gap-3 p-3.5">
        <span className="relative size-11 shrink-0 overflow-hidden rounded-full bg-accent">
          {pro.avatarUrl && !avatarFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pro.avatarUrl}
              alt=""
              loading="lazy"
              onError={() => setAvatarFailed(true)}
              className="size-full object-cover"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-[15px] font-semibold text-accent-foreground">
              {initials(firstName, lastName)}
            </span>
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="t-heading flex min-w-0 items-center gap-1">
              <span className="truncate">{pro.displayName}</span>
              {pro.isVerified ? <BadgeCheck className="size-4 shrink-0 text-primary" /> : null}
            </p>
            {rating > 0 ? (
              <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold">
                <Star className="size-3.5 fill-foreground text-foreground" />
                <span className="t-num">{rating.toFixed(1)}</span>
                <span className="t-num font-normal text-muted-foreground">({pro.totalReviews})</span>
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                Nuevo
              </span>
            )}
          </div>

          <p className="t-label mt-0.5 truncate text-muted-foreground">
            {pro.categories.map((c) => c.name).join(" · ") || "Profesional"}
            {pro.topServices.length > 0 ? ` · ${pro.topServices[0].name}` : ""}
          </p>

          {/* Sin portada, precio y distancia se muestran acá para no perder la información clave. */}
          {!showCover ? (
            <div className="mt-1.5 flex items-baseline gap-3">
              {pro.distanceKm !== null ? (
                <span className="t-label flex items-center gap-1 text-muted-foreground">
                  <MapPin className="size-3.5" />
                  {formatDistance(pro.distanceKm)}
                </span>
              ) : null}
              {pro.priceFrom ? (
                <span className="t-label text-muted-foreground">
                  desde{" "}
                  <span className="t-num text-[15px] font-bold text-foreground">
                    {formatMoney(pro.priceFrom)}
                  </span>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
