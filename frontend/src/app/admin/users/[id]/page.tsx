"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { PageSpinner, Spinner } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { adminApi } from "@/lib/api/admin";
import { apiErrorMessage } from "@/lib/api/client";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { roleLabels, roleStatusMeta, tierLabels, userStatusMeta } from "@/lib/status-meta";

export default function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [reason, setReason] = useState("");

  const query = useQuery({ queryKey: ["admin", "user", id], queryFn: () => adminApi.getUser(id) });

  const suspendMutation = useMutation({
    mutationFn: () => adminApi.suspendUser(id, reason),
    onSuccess: () => {
      toast.success("Usuario suspendido");
      setSuspendOpen(false);
      queryClient.invalidateQueries({ queryKey: ["admin", "user", id] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const reactivateMutation = useMutation({
    mutationFn: () => adminApi.reactivateUser(id),
    onSuccess: () => {
      toast.success("Usuario reactivado");
      queryClient.invalidateQueries({ queryKey: ["admin", "user", id] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (query.isLoading) return <PageSpinner />;
  if (query.isError || !query.data) return <p className="text-sm text-muted-foreground">No encontramos este usuario.</p>;

  const u = query.data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/admin/users" className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <ArrowLeft className="size-4" /> Usuarios
      </Link>

      <PageHeader
        title={`${u.firstName} ${u.lastName}`}
        description={u.email}
        actions={
          u.status === "SUSPENDED" ? (
            <Button variant="outline" disabled={reactivateMutation.isPending} onClick={() => reactivateMutation.mutate()}>
              Reactivar
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setSuspendOpen(true)}>
              Suspender
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Cuenta</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-muted-foreground">Estado</p>
            <StatusBadge map={userStatusMeta} status={u.status} />
          </div>
          <div>
            <p className="text-muted-foreground">Rol activo</p>
            <p className="font-medium">{roleLabels[u.activeRole]}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Teléfono</p>
            <p className="font-medium">{u.phone ?? "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Registrado</p>
            <p className="font-medium">{formatDate(u.createdAt)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Último login</p>
            <p className="font-medium">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Email verificado</p>
            <p className="font-medium">{u.emailVerifiedAt ? formatDate(u.emailVerifiedAt) : "No"}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Roles</h2>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {u.roleAssignments.map((r) => (
            <div key={r.role} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm">
              {roleLabels[r.role]}
              <StatusBadge map={roleStatusMeta} status={r.status} />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Actividad</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-2xl font-semibold leading-none">{formatNumber(u.stats.appointmentsAsClient)}</p>
            <p className="text-xs text-muted-foreground">turnos como cliente</p>
          </div>
          <div>
            <p className="text-2xl font-semibold leading-none">{formatNumber(u.stats.appointmentsAsProfessional)}</p>
            <p className="text-xs text-muted-foreground">turnos como profesional</p>
          </div>
          <div>
            <p className="text-2xl font-semibold leading-none">{formatNumber(u.stats.noShowCount)}</p>
            <p className="text-xs text-muted-foreground">no-shows</p>
          </div>
          <div>
            <p className="text-2xl font-semibold leading-none">{formatNumber(u.stats.pointsBalance)}</p>
            <p className="text-xs text-muted-foreground">puntos</p>
          </div>
          <div>
            <p className="text-2xl font-semibold leading-none">{u.stats.level ? tierLabels[u.stats.level] : "—"}</p>
            <p className="text-xs text-muted-foreground">nivel de fidelidad</p>
          </div>
        </CardContent>
      </Card>

      <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Suspender usuario</DialogTitle>
            <DialogDescription>
              Se cierra su sesión activa y no va a poder operar hasta que lo reactives. Explicá el motivo.
            </DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} minLength={3} maxLength={500} placeholder="Motivo…" />
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={reason.trim().length < 3 || suspendMutation.isPending}
              onClick={() => suspendMutation.mutate()}
            >
              {suspendMutation.isPending ? <Spinner /> : null}
              Suspender
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
