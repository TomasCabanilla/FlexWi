"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FlexiLogo } from "@/components/brand/flexi";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import type { NavItem } from "@/components/layout/nav-config";
import { roleLabels } from "@/lib/status-meta";
import type { UserRole } from "@/lib/api/types";

function useIsActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(href + "/");
}

function Brand({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center", className)} aria-label="FlexWi — inicio">
      <FlexiLogo />
    </Link>
  );
}

function SidebarNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const isActive = useIsActive();
  return (
    <nav className="flex flex-col gap-0.5 px-3">
      {items.map((item) => {
        const active = isActive(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <Icon className={cn("size-[18px] shrink-0", active ? "text-primary" : "text-muted-foreground")} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Barra inferior de mobile: los accesos principales siempre a un pulgar de distancia. */
function BottomNav({ items, onMore }: { items: NavItem[]; onMore: () => void }) {
  const isActive = useIsActive();
  const primary = items.filter((i) => i.primary).slice(0, 4);
  const hasMore = items.length > primary.length;

  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur lg:hidden">
      <div className="flex items-stretch">
        {primary.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className={cn("size-[22px]", active && "fill-primary/10")} />
              {item.shortLabel ?? item.label}
            </Link>
          );
        })}
        {hasMore ? (
          <button
            type="button"
            onClick={onMore}
            className="flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-muted-foreground"
          >
            <MoreHorizontal className="size-[22px]" />
            Más
          </button>
        ) : null}
      </div>
    </nav>
  );
}

/**
 * Pone "Sección · FlexWi" en el título de la pestaña. Las páginas del panel son client
 * components, así que no pueden exportar `metadata`; sincronizarlo acá garantiza que el
 * nombre de la app esté presente en todas.
 */
function useDocumentTitle(navItems: NavItem[]) {
  const pathname = usePathname();
  useEffect(() => {
    const match = [...navItems]
      .sort((a, b) => b.href.length - a.href.length)
      .find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
    document.title = match ? `${match.label} · FlexWi` : "FlexWi";
  }, [pathname, navItems]);
}

export function DashboardShell({
  role,
  navItems,
  children,
}: {
  role: UserRole;
  navItems: NavItem[];
  children: React.ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  useDocumentTitle(navItems);

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <Brand className="px-5 py-5" />
        <p className="px-5 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {roleLabels[role]}
        </p>
        <div className="flex-1 overflow-y-auto pb-4">
          <SidebarNav items={navItems} />
        </div>
      </aside>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[80vh] rounded-t-3xl bg-background p-0 pb-8">
          <SheetTitle className="px-5 pb-2 pt-5 text-left text-base">Menú</SheetTitle>
          <div className="overflow-y-auto pb-4">
            <SidebarNav items={navItems} onNavigate={() => setMoreOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <Brand className="lg:hidden" />
          {/* En desktop el logo vive en el sidebar; acá dejamos la sección actual para que
              siempre se sepa dónde está parado el usuario y bajo qué app. */}
          <span className="hidden items-center gap-2 lg:flex">
            <span className="text-[13px] font-semibold text-muted-foreground">FlexWi</span>
            <span className="text-muted-foreground/40">/</span>
            <span className="text-[13px] font-semibold">{roleLabels[role]}</span>
          </span>
          <div className="flex-1" />
          <NotificationBell />
          <ThemeToggle />
          <UserMenu currentRole={role} />
        </header>

        {/* pb-28 deja aire para la bottom nav en mobile (sin ella el último item queda tapado). */}
        <main className="flex-1 px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:pb-10">
          <div className="animate-rise mx-auto w-full max-w-6xl space-y-6">{children}</div>
        </main>
      </div>

      <BottomNav items={navItems} onMore={() => setMoreOpen(true)} />
    </div>
  );
}
