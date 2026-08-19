import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useAuth } from "@/lib/auth/auth-context";
import { registerForPush, unregisterPush } from "@/lib/push";
import type { UserRole } from "@/lib/api/types";

const HOME_BY_ROLE: Record<UserRole, string> = {
  CLIENT: "/(client)",
  PROFESSIONAL: "/(professional)",
  OWNER: "/(owner)",
  ADMIN: "/(client)",
};

/**
 * Conecta las notificaciones push con la sesión y con la navegación.
 *
 * Vive como componente y no como efecto suelto porque necesita tres cosas a la vez: saber
 * si hay sesión (para registrar el dispositivo contra el usuario correcto), el router (para
 * abrir el turno que se tocó) y el cliente de queries (para refrescar lo que cambió).
 *
 * No renderiza nada.
 */
export function PushGate() {
  const { isAuthenticated, user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const tokenRef = useRef<string | null>(null);

  // Registro / baja del dispositivo según el estado de sesión.
  useEffect(() => {
    let cancelled = false;

    if (isAuthenticated) {
      void registerForPush().then((token) => {
        if (!cancelled) tokenRef.current = token;
      });
    } else if (tokenRef.current) {
      void unregisterPush(tokenRef.current);
      tokenRef.current = null;
    }

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // Aviso recibido con la app abierta: invalidamos para que la pantalla se actualice sola.
  useEffect(() => {
    // En web no hay listeners nativos que suscribir.
    if (Platform.OS === "web") return;

    const received = Notifications.addNotificationReceivedListener(() => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["appointments"] });
      void queryClient.invalidateQueries({ queryKey: ["rentals"] });
    });

    // El usuario tocó el aviso: lo llevamos directo a lo que cambió.
    const responded = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as {
        relatedEntity?: string;
        relatedId?: string;
      };
      const base = user ? HOME_BY_ROLE[user.activeRole] : null;
      if (!base) return;
      // El dueño no tiene pantalla de turno; su bandeja es el destino correcto.
      if (base !== "/(owner)" && data?.relatedEntity === "Appointment" && data.relatedId) {
        router.push(`${base}/appointment/${data.relatedId}` as never);
      } else {
        router.push(`${base}/notifications` as never);
      }
    });

    return () => {
      received.remove();
      responded.remove();
    };
  }, [queryClient, router, user]);

  return null;
}
