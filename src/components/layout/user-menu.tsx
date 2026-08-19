"use client";

import { LogOut, Repeat, UserCog } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth/auth-context";
import { initials } from "@/lib/format";
import { roleLabels } from "@/lib/status-meta";
import { roleBasePath } from "@/components/layout/nav-config";
import type { UserRole } from "@/lib/api/types";

export function UserMenu({ currentRole }: { currentRole: UserRole }) {
  const { user, logout, switchActiveRole } = useAuth();
  const router = useRouter();

  if (!user) return null;

  const otherApprovedRoles = user.roles.filter(
    (r) => r.status === "APPROVED" && r.role !== currentRole && r.role !== "ADMIN",
  );

  async function handleSwitch(role: Exclude<UserRole, "ADMIN">) {
    await switchActiveRole(role);
    router.push(roleBasePath[role]);
  }

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "ghost", className: "h-9 gap-2 px-2" })}>
        <Avatar className="size-7">
          <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
            {initials(user.firstName, user.lastName)}
          </AvatarFallback>
        </Avatar>
        <span className="hidden text-sm font-medium sm:inline">{user.firstName}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col">
            <span className="font-medium">
              {user.firstName} {user.lastName}
            </span>
            <span className="text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href={`${roleBasePath[currentRole]}/profile`} />}>
          <UserCog className="size-4" /> Mi cuenta
        </DropdownMenuItem>
        {otherApprovedRoles.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            {otherApprovedRoles.map((r) => (
              <DropdownMenuItem
                key={r.role}
                onClick={() => handleSwitch(r.role as Exclude<UserRole, "ADMIN">)}
              >
                <Repeat className="size-4" /> Ver como {roleLabels[r.role]}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={handleLogout}>
          <LogOut className="size-4" /> Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
