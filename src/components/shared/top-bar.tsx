import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Bell } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Avatar } from "@/components/ui/avatar";
import { Text } from "@/components/ui/text";
import { notificationsApi } from "@/lib/api/notifications";
import { useAuth } from "@/lib/auth/auth-context";
import { colors } from "@/lib/theme";

/**
 * Barra superior de las pantallas de inicio: campana con contador y avatar que lleva a la
 * cuenta.
 *
 * En web esto vivía en el `DashboardShell` (header fijo con menú de usuario). Acá se vuelve
 * un componente suelto porque cada rol tiene su propio inicio y no hay shell compartido: sin
 * esto, novedades y "mi cuenta" quedarían sin ninguna puerta de entrada, porque las cinco
 * tabs ya están ocupadas por el trabajo del rol.
 */
export function TopBar({ basePath }: { basePath: "/(client)" | "/(professional)" | "/(owner)" }) {
  const router = useRouter();
  const { user } = useAuth();

  const unread = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationsApi.unreadCount(),
    // La campana se mira de reojo: no hace falta pegarle al servidor en cada foco.
    staleTime: 60_000,
  });

  const count = unread.data?.count ?? 0;

  return (
    <View className="flex-row items-center justify-end gap-1 px-4 pt-1">
      <Pressable
        onPress={() => router.push(`${basePath}/notifications` as never)}
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `Novedades, ${count} sin leer` : "Novedades"}
        hitSlop={6}
        className="size-11 items-center justify-center rounded-full"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}
      >
        <Bell size={21} color={colors.foreground} />
        {count > 0 ? (
          <View className="absolute right-1.5 top-1.5 min-w-[18px] items-center justify-center rounded-full bg-destructive px-1">
            <Text className="text-[10px] font-bold text-destructive-foreground">
              {count > 9 ? "9+" : count}
            </Text>
          </View>
        ) : null}
      </Pressable>

      <Pressable
        onPress={() => router.push(`${basePath}/profile` as never)}
        accessibilityRole="button"
        accessibilityLabel="Mi cuenta"
        hitSlop={6}
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}
      >
        <Avatar firstName={user?.firstName} lastName={user?.lastName} size={34} />
      </Pressable>
    </View>
  );
}
