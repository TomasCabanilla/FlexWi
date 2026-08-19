"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCog } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { apiErrorMessage } from "@/lib/api/client";
import { adminApi } from "@/lib/api/admin";
import { usersApi } from "@/lib/api/auth";
import { roleLabels } from "@/lib/status-meta";

interface PendingItem {
  assignmentId: string;
  role: string;
  userId: string;
  name: string;
  email: string;
}

export default function AdminRolesPage() {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["admin", "users", "for-roles"],
    queryFn: () => adminApi.listUsers({ limit: 100 }),
  });

  const pending: PendingItem[] = (query.data?.items ?? []).flatMap((u) =>
    u.roleAssignments
      .filter((r) => r.status === "PENDING" && r.id)
      .map((r) => ({
        assignmentId: r.id as string,
        role: r.role,
        userId: u.id,
        name: `${u.firstName} ${u.lastName}`,
        email: u.email,
      })),
  );

  const approveMutation = useMutation({
    mutationFn: (assignmentId: string) => usersApi.approveRoleAssignment(assignmentId),
    onSuccess: () => {
      toast.success("Rol aprobado");
      queryClient.invalidateQueries({ queryKey: ["admin", "users", "for-roles"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const rejectMutation = useMutation({
    mutationFn: (assignmentId: string) => usersApi.rejectRoleAssignment(assignmentId),
    onSuccess: () => {
      toast.success("Rol rechazado");
      setRejecting(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "users", "for-roles"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Solicitudes de rol" description="Profesionales y dueños esperando aprobación." />
      {query.isLoading ? (
        <ListSkeleton count={4} />
      ) : pending.length === 0 ? (
        <EmptyState icon={UserCog} title="No hay solicitudes pendientes" />
      ) : (
        <div className="space-y-2">
          {pending.map((p) => (
            <div key={p.assignmentId} className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5">
              <div>
                <p className="text-sm font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {p.email} · quiere ser <span className="font-medium">{roleLabels[p.role]}</span>
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate(p.assignmentId)}
                >
                  Aprobar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={rejectMutation.isPending && rejecting === p.assignmentId}
                  onClick={() => {
                    setRejecting(p.assignmentId);
                    rejectMutation.mutate(p.assignmentId);
                  }}
                >
                  Rechazar
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
