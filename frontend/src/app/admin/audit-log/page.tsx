"use client";

import { useQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { adminApi } from "@/lib/api/admin";
import { formatDateTime } from "@/lib/format";

export default function AdminAuditLogPage() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");

  const query = useQuery({
    queryKey: ["admin", "audit-log", action, entityType],
    queryFn: () => adminApi.auditLog({ action: action || undefined, entityType: entityType || undefined, limit: 50 }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Auditoría" description="Registro de acciones sensibles del sistema." />

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input placeholder="Filtrar por acción (ej: USER_SUSPENDED)" value={action} onChange={(e) => setAction(e.target.value)} />
        <Input placeholder="Filtrar por entidad (ej: Appointment)" value={entityType} onChange={(e) => setEntityType(e.target.value)} />
      </div>

      {query.isLoading ? (
        <ListSkeleton count={6} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState icon={ScrollText} title="Sin registros" />
      ) : (
        <div className="space-y-1.5">
          {query.data.items.map((e) => (
            <Card key={e.id}>
              <CardContent className="space-y-1 py-3">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-xs font-medium">{e.action}</p>
                  <span className="text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {e.entityType} #{e.entityId.slice(0, 8)} {e.actorUserId ? `· actor ${e.actorUserId.slice(0, 8)}` : ""}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
