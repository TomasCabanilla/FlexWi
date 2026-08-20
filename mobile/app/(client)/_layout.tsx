import { Stack } from "expo-router";
import { RoleGuard } from "@/components/role-guard";

/**
 * Pila del cliente. Las cinco secciones viven adentro de `(tabs)`; todo lo demás (detalle de
 * turno, perfil, novedades) se apila ENCIMA de las tabs.
 *
 * Es la diferencia con la web, donde el detalle era otra página del mismo shell: en móvil
 * una pantalla de detalle tiene que ocupar todo y volverse con el gesto de atrás. Si la
 * dejáramos como una tab más, quedaría la barra inferior tapando las acciones del turno.
 */
export default function ClientLayout() {
  return (
    <RoleGuard role="CLIENT">
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="appointment/[id]" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="notifications" />
      </Stack>
    </RoleGuard>
  );
}
