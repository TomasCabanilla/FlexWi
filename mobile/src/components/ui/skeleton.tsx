import { useEffect, useRef } from "react";
import { Animated, Platform, View } from "react-native";
import { cn } from "@/lib/utils";

/** En web no hay módulo de animaciones nativo; forzarlo sólo genera una advertencia. */
const NATIVE_DRIVER = Platform.OS !== "web";

/**
 * Bloque de carga. Late en opacidad para que se lea como "viene contenido" y no como un
 * elemento gris más de la interfaz. `useNativeDriver` mantiene la animación en el hilo de
 * UI: sigue latiendo aunque JS esté ocupado parseando la respuesta. En web ese módulo
 * nativo no existe, así que ahí la animación corre en JS.
 */
export function Skeleton({ className }: { className?: string }) {
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: NATIVE_DRIVER }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={{ opacity: pulse }} className={cn("rounded-xl bg-muted", className)} />
  );
}

/** Esqueleto de lista de tarjetas: el estado de carga que más se repite en la app. */
export function CardListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <View
          key={i}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <Skeleton className="size-12 rounded-2xl" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </View>
        </View>
      ))}
    </View>
  );
}
