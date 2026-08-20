"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { EmptyState } from "@/components/shared/empty-state";
import { notificationsApi } from "@/lib/api/notifications";
import { formatRelative } from "@/lib/format";
import { useAuth } from "@/lib/auth/auth-context";

export function NotificationBell() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const basePath = "/" + (pathname.split("/")[1] || "client");

  const unreadQuery = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => notificationsApi.unreadCount(),
    enabled: isAuthenticated,
    refetchInterval: 30_000,
  });

  const listQuery = useQuery({
    queryKey: ["notifications", "list"],
    queryFn: () => notificationsApi.list({ limit: 15 }),
    enabled: isAuthenticated,
  });

  const unread = unreadQuery.data?.count ?? 0;

  async function markAllRead() {
    await notificationsApi.markAllRead();
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  async function markRead(id: string) {
    await notificationsApi.markRead(id);
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  if (!isAuthenticated) return null;

  return (
    <Popover>
      <PopoverTrigger
        className={buttonVariants({ variant: "ghost", size: "icon", className: "relative" })}
        aria-label="Notificaciones"
      >
        <Bell className="size-4" />
        {unread > 0 ? (
          <Badge className="absolute -top-1 -right-1 h-4 min-w-4 justify-center rounded-full px-1 text-[10px]">
            {unread > 9 ? "9+" : unread}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2">
          <p className="text-sm font-medium">Notificaciones</p>
          {unread > 0 ? (
            <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={markAllRead}>
              <CheckCheck className="size-3.5" /> Marcar todas
            </Button>
          ) : null}
        </div>
        <Separator />
        <ScrollArea className="h-80">
          {listQuery.data && listQuery.data.items.length > 0 ? (
            <ul className="divide-y divide-border">
              {listQuery.data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => !n.isRead && markRead(n.id)}
                    className="w-full px-3 py-3 text-left transition-colors hover:bg-muted/60"
                  >
                    <div className="flex items-start gap-2">
                      {!n.isRead ? <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" /> : <span className="mt-1.5 size-1.5 shrink-0" />}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium leading-snug text-foreground">{n.title}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2">{n.body}</p>
                        <p className="text-[11px] text-muted-foreground">{formatRelative(n.createdAt)}</p>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Bell} title="Sin notificaciones" description="Te vamos a avisar acá cuando pase algo." className="border-none" />
          )}
        </ScrollArea>
        <Separator />
        <Link
          href={`${basePath}/notifications`}
          className="block px-3 py-2 text-center text-xs font-medium text-primary hover:underline"
        >
          Ver todas
        </Link>
      </PopoverContent>
    </Popover>
  );
}
