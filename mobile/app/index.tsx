import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { colors } from "@/lib/theme";
import { useAuth } from "@/lib/auth/auth-context";
import type { UserRole } from "@/lib/api/types";

/** A qué sección entra cada rol al abrir la app. */
const HOME_BY_ROLE: Record<UserRole, string> = {
  CLIENT: "/(client)",
  PROFESSIONAL: "/(professional)",
  OWNER: "/(owner)",
  ADMIN: "/(client)", // el panel de admin no se porta a móvil: es trabajo de escritorio
};

/**
 * Puerta de entrada: mientras se hidrata la sesión guardada mostramos un loader, y después
 * mandamos a la sección del rol activo. Sin esto, el primer frame parpadearía al login
 * aunque el usuario ya tuviera sesión.
 */
export default function Index() {
  const { isLoading, isAuthenticated, user } = useAuth();

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!isAuthenticated || !user) return <Redirect href="/login" />;
  return <Redirect href={HOME_BY_ROLE[user.activeRole] as never} />;
}
