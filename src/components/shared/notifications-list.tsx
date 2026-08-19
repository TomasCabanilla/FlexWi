"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { notificationsApi } from "@/lib/api/notifications";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export function NotificationsList() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["notifications", "list", "full"], queryFn: () => notificationsApi.list({ limit: 50 }) });

  async function markRead(id: string) {
    await notificationsApi.markRead(id);
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  async function markAllRead() {
    await notificationsApi.markAllRead();
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificaciones"
        description="Turnos, pagos y novedades de tu cuenta."
        actions={
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <CheckCheck className="size-4" /> Marcar todas como leídas
          </Button>
        }
      />
      {query.isLoading ? (
        <ListSkeleton count={5} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState icon={Bell} title="Sin notificaciones" description="Acá vas a ver novedades de tu cuenta." />
      ) : (
        <div className="space-y-1.5">
          {query.data.items.map((n) => (
            <button
              key={n.id}
              onClick={() => !n.isRead && markRead(n.id)}
              className={cn(
                "flex w-full items-start gap-3 rounded-lg border border-border px-4 py-3 text-left transition-colors hover:bg-muted/40",
                !n.isRead && "bg-primary/[0.03]",
              )}
            >
              {!n.isRead ? <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" /> : <span className="mt-1.5 size-1.5 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{n.title}</p>
                <p className="text-sm text-muted-foreground">{n.body}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{formatRelative(n.createdAt)}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
