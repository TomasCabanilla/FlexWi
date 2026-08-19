import { Stack } from "expo-router";
import { RoleGuard } from "@/components/role-guard";

/**
 * Pila del profesional. Las cinco herramientas de todos los días viven en `(tabs)`; el
 * resto (analíticas, promociones, premios, reseñas, documentos) se apila encima.
 *
 * El corte es deliberado: la barra inferior sólo tiene lugar para cinco cosas y las cinco
 * tienen que ser las que se usan a diario. Lo demás se entra desde el inicio.
 */
export default function ProfessionalLayout() {
  return (
    <RoleGuard role="PROFESSIONAL">
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="appointment/[id]" />
        <Stack.Screen name="reviews" />
        <Stack.Screen name="rewards" />
        <Stack.Screen name="promotions" />
        <Stack.Screen name="analytics" />
        <Stack.Screen name="documents" />
        <Stack.Screen name="notifications" />
      </Stack>
    </RoleGuard>
  );
}
