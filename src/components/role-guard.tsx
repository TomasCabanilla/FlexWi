import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import { useAuth } from "@/lib/auth/auth-context";
import { roleLabels } from "@/components/shared/status-badge";
import type { UserRole } from "@/lib/api/types";

/**
 * Portón de cada sección. Sin sesión manda al login; con sesión pero sin el rol aprobado
 * explica qué falta en vez de dejar una pantalla en blanco.
 */
export function RoleGuard({ role, children }: { role: UserRole; children: React.ReactNode }) {
  const { isLoading, isAuthenticated, hasApprovedRole, hasPendingRole, logout } = useAuth();

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!isAuthenticated) return <Redirect href="/login" />;

  if (!hasApprovedRole(role)) {
    const pending = hasPendingRole(role);
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-background px-8">
        <Text variant="title" className="text-center">
          {pending ? "Tu solicitud está en revisión" : `Necesitás el rol de ${roleLabels[role]}`}
        </Text>
        <Text variant="body" muted className="text-center">
          {pending
            ? `Un administrador tiene que aprobar tu acceso como ${roleLabels[role].toLowerCase()}. Te avisamos cuando esté listo.`
            : "No tenés permisos para ver esta sección."}
        </Text>
        <Button variant="outline" className="mt-2" onPress={() => void logout()}>
          Cerrar sesión
        </Button>
      </View>
    );
  }

  return <>{children}</>;
}
