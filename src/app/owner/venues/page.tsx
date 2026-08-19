"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronRight, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkButton } from "@/components/shared/link-button";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { venuesApi } from "@/lib/api/venues";
import { venueStatusMeta } from "@/lib/status-meta";

export default function OwnerVenuesPage() {
  const query = useQuery({ queryKey: ["venues", "mine"], queryFn: () => venuesApi.listMine() });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mis locales"
        description="Los espacios que publicás para que los profesionales alquilen."
        actions={
          <LinkButton href="/owner/venues/new">
            <Plus className="size-4" /> Nuevo local
          </LinkButton>
        }
      />
      {query.isLoading ? (
        <ListSkeleton count={3} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Todavía no publicaste ningún local"
          description="Cargalo una sola vez con sus espacios, fotos y horarios. Toma un par de minutos."
          action={
            <LinkButton href="/owner/venues/new">
              <Plus className="size-4" /> Publicar mi local
            </LinkButton>
          }
        />
      ) : (
        <div className="stagger space-y-2">
          {query.data.map((v) => (
            <Link
              key={v.id}
              href={`/owner/venues/${v.id}`}
              className="interactive flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-card"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <Building2 className="size-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[14px] font-semibold">{v.name}</span>
                  <StatusBadge map={venueStatusMeta} status={v.status} />
                </span>
                <span className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-muted-foreground">
                  <MapPin className="size-3 shrink-0" />
                  {v.address}, {v.city}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
