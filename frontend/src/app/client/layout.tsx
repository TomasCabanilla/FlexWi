"use client";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { clientNav } from "@/components/layout/nav-config";
import { RoleGuard } from "@/components/layout/role-guard";

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role="CLIENT">
      <DashboardShell role="CLIENT" navItems={clientNav}>
        {children}
      </DashboardShell>
    </RoleGuard>
  );
}
