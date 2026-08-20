import { Stack } from "expo-router";
import { RoleGuard } from "@/components/role-guard";

/**
 * Pila del dueño. Las tabs cubren el día a día (inicio, locales, reservas, promos, cuenta);
 * el alta de local, el detalle de cada espacio y los reportes se apilan encima porque son
 * pantallas largas de formulario que necesitan todo el alto.
 */
export default function OwnerLayout() {
  return (
    <RoleGuard role="OWNER">
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="venue/new" />
        <Stack.Screen name="venue/[id]/index" />
        <Stack.Screen name="venue/[id]/space/[spaceId]" />
        <Stack.Screen name="analytics" />
        <Stack.Screen name="documents" />
        <Stack.Screen name="notifications" />
      </Stack>
    </RoleGuard>
  );
}
