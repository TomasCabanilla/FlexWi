import "../global.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PushGate } from "@/components/push-gate";
import { WebFrame } from "@/components/web-frame";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/lib/auth/auth-context";
import { installWebStyles } from "@/lib/web-styles";

// Cursores, foco y scrollbars del navegador. En nativo no hace nada.
installWebStyles();

export default function RootLayout() {
  // El cliente vive en estado para que no se recree en cada render (y pierda la caché).
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // En móvil la red se corta seguido: un reintento evita pantallas vacías por un
            // bache momentáneo, sin quedar colgado si el backend está caído de verdad.
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    // GestureHandlerRootView tiene que envolver TODO: sin esto los gestos de las pantallas
    // apiladas (deslizar para volver) no llegan a registrarse en Android.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            {/* El proveedor de avisos va por dentro de auth: los errores de sesión también avisan. */}
            <ToastProvider>
              {/* Registra el dispositivo y abre el turno cuando se toca un aviso. */}
              <PushGate />
              <StatusBar style="dark" />
              {/* En escritorio la app se encuadra en una columna; en móvil no hace nada. */}
              <WebFrame>
                <Stack screenOptions={{ headerShown: false }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="login" />
                  <Stack.Screen name="register" />
                  <Stack.Screen name="forgot-password" />
                  <Stack.Screen name="reset-password" />
                  <Stack.Screen name="verify-email" />
                  <Stack.Screen name="(client)" />
                  <Stack.Screen name="(professional)" />
                  <Stack.Screen name="(owner)" />
                </Stack>
              </WebFrame>
            </ToastProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
