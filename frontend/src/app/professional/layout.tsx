"use client";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { professionalNav } from "@/components/layout/nav-config";
import { RoleGuard } from "@/components/layout/role-guard";

export default function ProfessionalLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role="PROFESSIONAL">
      <DashboardShell role="PROFESSIONAL" navItems={professionalNav}>
        {children}
      </DashboardShell>
    </RoleGuard>
  );
}
