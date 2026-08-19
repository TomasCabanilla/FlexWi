"use client";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ownerNav } from "@/components/layout/nav-config";
import { RoleGuard } from "@/components/layout/role-guard";

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role="OWNER">
      <DashboardShell role="OWNER" navItems={ownerNav}>
        {children}
      </DashboardShell>
    </RoleGuard>
  );
}
