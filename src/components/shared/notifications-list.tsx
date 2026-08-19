import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Bell, CheckCheck } from "lucide-react-native";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader } from "@/components/shared/screen";
import { Button } from "@/components/ui/button";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { notificationsApi } from "@/lib/api/notifications";
import { formatRelative } from "@/lib/format";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/lib/api/types";

/**
 * Bandeja de notificaciones, compartida por los tres roles (igual que en web).
 *
 * Novedad respecto de la web: tocar una notificación de turno navega al turno. En una app
 * de celular la notificación ES el punto de entrada; dejarla como texto muerto obliga a
 * buscar el turno a mano en otra pestaña.
 */
export function NotificationsScreen({
  basePath,
}: {
  basePath: "/(client)" | "/(professional)" | "/(owner)";
}) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const query = useQuery({
    queryKey: ["notifications", "list"],
    queryFn: () => notificationsApi.list({ limit: 50 }),
  });

  const markAll = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  async function open(n: AppNotification) {
    if (!n.isRead) {
      await notificationsApi.markRead(n.id).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
    // El dueño no tiene pantalla de turno: sus avisos son de alquileres y disputas, que se
    // miran desde Reservas. Navegar a una ruta inexistente dejaría la pila en blanco.
    if (basePath !== "/(owner)" && n.relatedEntity === "Appointment" && n.relatedId) {
      router.push(`${basePath}/appointment/${n.relatedId}` as never);
    }
  }

  const items = query.data?.items ?? [];
  const unread = items.filter((n) => !n.isRead).length;

  return (
    <Screen>
      <ScreenHeader
        title="Novedades"
        description="Turnos, pagos y avisos de tu cuenta."
        back
        right={
          unread > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              loading={markAll.isPending}
              onPress={() => markAll.mutate()}
            >
              <CheckCheck size={16} color={colors.primary} />
              <Text variant="label" className="font-semibold text-primary">
                Leer todo
              </Text>
            </Button>
          ) : undefined
        }
      />

      {query.isLoading ? (
        <View className="px-4">
          <CardListSkeleton rows={5} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerClassName="gap-1.5 px-4 pb-10"
          refreshControl={
            <RefreshControl
              refreshing={query.isFetching && !query.isLoading}
              onRefresh={() => void query.refetch()}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => void open(item)}
              className={cn(
                "flex-row items-start gap-3 rounded-xl border border-border px-4 py-3",
                item.isRead ? "bg-card" : "bg-accent/60",
              )}
              style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
            >
              <View className={cn("mt-2 size-2 rounded-full", !item.isRead && "bg-primary")} />
              <View className="min-w-0 flex-1">
                <Text variant="body" className="font-semibold">
                  {item.title}
                </Text>
                <Text variant="label" muted className="mt-0.5">
                  {item.body}
                </Text>
                <Text variant="label" muted className="mt-1 opacity-70">
                  {formatRelative(item.createdAt)}
                </Text>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={Bell}
              title="Sin novedades"
              description="Acá van a aparecer los avisos de tus turnos y pagos."
            />
          }
        />
      )}
    </Screen>
  );
}
