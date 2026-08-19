import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ArrowRight, Building2, CircleCheck, Clock3, Compass } from "lucide-react-native";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { usersApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { colors } from "@/lib/theme";
import type { UserRole } from "@/lib/api/types";

const INFO: Record<
  "PROFESSIONAL" | "OWNER",
  { icon: typeof Compass; title: string; description: string; home: string }
> = {
  PROFESSIONAL: {
    icon: Compass,
    title: "Trabajá como profesional",
    description: "Atendé donde te convenga y tené tu perfil público.",
    home: "/(professional)",
  },
  OWNER: {
    icon: Building2,
    title: "Publicá tu local",
    description: "Convertí tus espacios ociosos en ingresos extra.",
    home: "/(owner)",
  },
};

function RoleRow({ role }: { role: "PROFESSIONAL" | "OWNER" }) {
  const { hasApprovedRole, hasPendingRole, refetchUser, switchActiveRole } = useAuth();
  const router = useRouter();
  const info = INFO[role];
  const Icon = info.icon;
  const approved = hasApprovedRole(role);
  const pending = hasPendingRole(role);

  const request = useMutation({
    mutationFn: () => usersApi.requestRole(role),
    onSuccess: async () => {
      await refetchUser();
      toast.success("Solicitud enviada", "Un administrador la va a revisar.");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  async function goToPanel() {
    await switchActiveRole(role);
    router.replace(info.home as never);
  }

  return (
    <View className="gap-3 rounded-xl border border-border p-3.5">
      <View className="flex-row items-center gap-3">
        <View className="size-10 items-center justify-center rounded-xl bg-accent">
          <Icon size={18} color={colors.accentForeground} />
        </View>
        <View className="min-w-0 flex-1">
          <Text variant="body" className="font-semibold">
            {info.title}
          </Text>
          <Text variant="label" muted>
            {info.description}
          </Text>
        </View>
      </View>

      {approved ? (
        <View className="flex-row items-center gap-2">
          <Badge tone="success">Activo</Badge>
          <Button variant="outline" size="sm" className="flex-1" onPress={() => void goToPanel()}>
            <Text variant="label" className="font-semibold">
              Ir al panel
            </Text>
            <ArrowRight size={15} color={colors.foreground} />
          </Button>
        </View>
      ) : pending ? (
        <View className="flex-row items-center gap-1.5">
          <Clock3 size={14} color={colors.warningForeground} />
          <Text variant="label" className="font-medium text-warning-foreground">
            En revisión — te avisamos cuando esté aprobado
          </Text>
        </View>
      ) : (
        <Button
          variant="outline"
          size="sm"
          loading={request.isPending}
          onPress={() => request.mutate()}
        >
          Pedir acceso
        </Button>
      )}
    </View>
  );
}

/** Tarjeta de "otras formas de usar FlexWi". Oculta el rol de la sección donde se muestra. */
export function RequestRoleCard({ hide }: { hide?: UserRole }) {
  return (
    <Card className="gap-2.5 p-4">
      <Text variant="heading">Más formas de usar FlexWi</Text>
      {hide !== "PROFESSIONAL" ? <RoleRow role="PROFESSIONAL" /> : null}
      {hide !== "OWNER" ? <RoleRow role="OWNER" /> : null}
    </Card>
  );
}

/** Fila reutilizable de "dato + valor", que aparece en todos los detalles. */
export function InfoRow({
  icon: Icon,
  label,
  value,
  valueClassName,
}: {
  icon?: React.ComponentType<{ size?: number; color?: string }>;
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <View className="flex-row items-center gap-3 py-1.5">
      {Icon ? <Icon size={16} color={colors.mutedForeground} /> : null}
      <Text variant="label" muted className="flex-1">
        {label}
      </Text>
      <Text variant="label" className={valueClassName ?? "font-semibold"}>
        {value}
      </Text>
    </View>
  );
}

/** Métrica grande para los tableros: número protagonista, etiqueta abajo. */
export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="min-w-[45%] flex-1 gap-0.5 p-4">
      <Text variant="caption">{label}</Text>
      <Text variant="title" className="tabular-nums">
        {value}
      </Text>
      {hint ? (
        <Text variant="label" muted>
          {hint}
        </Text>
      ) : null}
    </Card>
  );
}
