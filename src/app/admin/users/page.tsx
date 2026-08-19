"use client";

import { useQuery } from "@tanstack/react-query";
import { Search, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { adminApi } from "@/lib/api/admin";
import { formatDate } from "@/lib/format";
import { roleLabels, userStatusMeta } from "@/lib/status-meta";
import type { UserRole, UserStatus } from "@/lib/api/types";

const roles: UserRole[] = ["CLIENT", "PROFESSIONAL", "OWNER", "ADMIN"];
const statuses: UserStatus[] = ["PENDING", "ACTIVE", "SUSPENDED", "DELETED"];

export default function AdminUsersPage() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState<UserRole | undefined>();
  const [status, setStatus] = useState<UserStatus | undefined>();

  const query = useQuery({
    queryKey: ["admin", "users", q, role, status],
    queryFn: () => adminApi.listUsers({ q: q || undefined, role, status, limit: 50 }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Usuarios" description="Buscá, filtrá y gestioná cuentas." />

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar por nombre o email…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
        <Select value={role} onValueChange={(v) => setRole((v as UserRole) ?? undefined)}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Rol" />
          </SelectTrigger>
          <SelectContent>
            {roles.map((r) => (
              <SelectItem key={r} value={r}>
                {roleLabels[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setStatus((v as UserStatus) ?? undefined)}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {query.isLoading ? (
        <ListSkeleton count={6} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState icon={Users} title="Sin resultados" />
      ) : (
        <div className="space-y-1.5">
          {query.data.items.map((u) => (
            <Link
              key={u.id}
              href={`/admin/users/${u.id}`}
              className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:bg-muted/40"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {u.firstName} {u.lastName}
                </p>
                <p className="text-xs text-muted-foreground">{u.email}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs text-muted-foreground">{formatDate(u.createdAt)}</span>
                <StatusBadge map={userStatusMeta} status={u.status} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
