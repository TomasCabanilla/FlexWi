import { useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Marco de pantalla.
 *
 * En web esto era el `DashboardShell` + `PageHeader`: sidebar, breadcrumb y título. En móvil
 * la navegación la resuelven las tabs y la pila, así que lo único que queda del shell es el
 * área segura y el título — pero conviene que viva en un componente para que las 35
 * pantallas no inventen cada una su propio padding superior.
 */
export function Screen({
  children,
  className,
  edges = ["top"],
}: {
  children: React.ReactNode;
  className?: string;
  edges?: ("top" | "bottom" | "left" | "right")[];
}) {
  return (
    <SafeAreaView className={cn("flex-1 bg-background", className)} edges={edges}>
      {children}
    </SafeAreaView>
  );
}

/**
 * Encabezado de pantalla. `back` agrega la flecha de volver: las pantallas de detalle no
 * tienen tabs abajo, así que sin esto se queda sin salida quien entró por un link.
 */
export function ScreenHeader({
  title,
  description,
  back,
  right,
  className,
}: {
  title: string;
  description?: string;
  back?: boolean;
  right?: React.ReactNode;
  className?: string;
}) {
  const router = useRouter();

  return (
    <View className={cn("gap-1 px-4 pb-3 pt-1", className)}>
      {back ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          className="-ml-2 mb-1 size-10 items-center justify-center rounded-full"
        >
          <ArrowLeft size={22} color={colors.foreground} />
        </Pressable>
      ) : null}

      <View className="flex-row items-start gap-3">
        <View className="min-w-0 flex-1">
          <Text variant="display" numberOfLines={2}>
            {title}
          </Text>
          {description ? (
            <Text variant="body" muted className="mt-1">
              {description}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
    </View>
  );
}

/** Contenido con scroll + "tirar para actualizar", que es el 80% de las pantallas. */
export function ScreenScroll({
  children,
  refreshing,
  onRefresh,
  className,
  contentClassName,
}: {
  children: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <ScrollView
      className={className}
      contentContainerClassName={cn("gap-5 px-4 pb-10", contentClassName)}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

/** Loader centrado a pantalla completa. */
export function ScreenLoader() {
  return (
    <View className="flex-1 items-center justify-center">
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

/** Bloque de sección: título en versalitas + contenido. Da ritmo vertical a las pantallas. */
export function Section({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <View className={cn("gap-2.5", className)}>
      {title || action ? (
        <View className="flex-row items-center justify-between gap-2">
          {title ? <Text variant="caption">{title}</Text> : <View />}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}
