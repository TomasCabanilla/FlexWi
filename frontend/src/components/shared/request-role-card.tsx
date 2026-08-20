"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Building2, Compass, CheckCircle2, Clock3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { apiErrorMessage, useAuth } from "@/lib/auth/auth-context";
import { usersApi } from "@/lib/api/auth";
import { roleBasePath } from "@/components/layout/nav-config";
import type { UserRole } from "@/lib/api/types";

const info: Record<"PROFESSIONAL" | "OWNER", { icon: typeof Compass; title: string; description: string }> = {
  PROFESSIONAL: {
    icon: Compass,
    title: "Sé profesional en FlexWi",
    description: "Atendé donde te convenga y conseguí tu perfil público.",
  },
  OWNER: {
    icon: Building2,
    title: "Publicá tu local",
    description: "Convertí tus espacios ociosos en ingresos extra.",
  },
};

function RoleRequestRow({ role }: { role: "PROFESSIONAL" | "OWNER" }) {
  const { hasApprovedRole, hasPendingRole, refetchUser, switchActiveRole } = useAuth();
  const router = useRouter();
  const Icon = info[role].icon;
  const approved = hasApprovedRole(role);
  const pending = hasPendingRole(role);

  const mutation = useMutation({
    mutationFn: () => usersApi.requestRole(role),
    onSuccess: async () => {
      await refetchUser();
      toast.success("Solicitud enviada. Un admin la va a revisar.");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  async function goToPanel() {
    await switchActiveRole(role);
    router.push(roleBasePath[role]);
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border px-4 py-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{info[role].title}</p>
        <p className="text-xs text-muted-foreground">{info[role].description}</p>
      </div>
      {approved ? (
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1 border-transparent bg-success/15 text-success">
            <CheckCircle2 className="size-3.5" /> Activo
          </Badge>
          <Button size="sm" variant="outline" onClick={goToPanel}>
            Ir al panel <ArrowRight className="size-3.5" />
          </Button>
        </div>
      ) : pending ? (
        <Badge variant="outline" className="gap-1 border-transparent bg-warning/20 text-warning-foreground">
          <Clock3 className="size-3.5" /> En revisión
        </Badge>
      ) : (
        <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          Pedir acceso
        </Button>
      )}
    </div>
  );
}

export function RequestRoleCard({ hide }: { hide?: UserRole }) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold">Más formas de usar FlexWi</h2>
      </CardHeader>
      <CardContent className="space-y-2">
        {hide !== "PROFESSIONAL" ? <RoleRequestRow role="PROFESSIONAL" /> : null}
        {hide !== "OWNER" ? <RoleRequestRow role="OWNER" /> : null}
      </CardContent>
    </Card>
  );
}
