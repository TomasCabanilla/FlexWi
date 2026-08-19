"use client";

import { useMutation } from "@tanstack/react-query";
import { Clock3, ShieldAlert } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageSpinner } from "@/components/shared/loading";
import { apiErrorMessage, useAuth } from "@/lib/auth/auth-context";
import { usersApi } from "@/lib/api/auth";
import { roleLabels } from "@/lib/status-meta";
import type { UserRole } from "@/lib/api/types";

function RoleNotApproved({ role }: { role: UserRole }) {
  const { hasPendingRole, refetchUser, logout } = useAuth();
  const router = useRouter();
  const pending = hasPendingRole(role);
  const canSelfRequest = role === "PROFESSIONAL" || role === "OWNER";
  const [requested, setRequested] = useState(false);

  const requestMutation = useMutation({
    mutationFn: () => usersApi.requestRole(role as "PROFESSIONAL" | "OWNER"),
    onSuccess: async () => {
      setRequested(true);
      await refetchUser();
      toast.success("Solicitud enviada. Un admin la va a revisar.");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-warning/20 text-warning-foreground">
            {pending || requested ? <Clock3 className="size-6" /> : <ShieldAlert className="size-6" />}
          </div>
          <CardTitle>
            {pending || requested ? "Tu solicitud está en revisión" : `Necesitás el rol de ${roleLabels[role]}`}
          </CardTitle>
          <CardDescription>
            {pending || requested
              ? `Un administrador tiene que aprobar tu acceso como ${roleLabels[role].toLowerCase()} antes de que puedas entrar. Te avisamos por email/notificación cuando esté listo.`
              : canSelfRequest
                ? `Todavía no pediste acceso como ${roleLabels[role].toLowerCase()}. Es gratis y lo revisa un administrador.`
                : "No tenés permisos para ver esta sección."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {canSelfRequest && !pending && !requested ? (
            <Button onClick={() => requestMutation.mutate()} disabled={requestMutation.isPending}>
              {requestMutation.isPending ? "Enviando…" : `Pedir acceso como ${roleLabels[role]}`}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => router.push("/")}>
            Volver al inicio
          </Button>
          <Button variant="ghost" onClick={() => logout().then(() => router.push("/login"))}>
            Cerrar sesión
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function RoleGuard({ role, children }: { role: UserRole; children: React.ReactNode }) {
  const { isLoading, isAuthenticated, hasApprovedRole } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, isAuthenticated, router, pathname]);

  if (isLoading || !isAuthenticated) return <PageSpinner />;
  if (!hasApprovedRole(role)) return <RoleNotApproved role={role} />;
  return <>{children}</>;
}
