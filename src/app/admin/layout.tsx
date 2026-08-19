"use client";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { adminNav } from "@/components/layout/nav-config";
import { RoleGuard } from "@/components/layout/role-guard";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role="ADMIN">
      <DashboardShell role="ADMIN" navItems={adminNav}>
        {children}
      </DashboardShell>
    </RoleGuard>
  );
}
