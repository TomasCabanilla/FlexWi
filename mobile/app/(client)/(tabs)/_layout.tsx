import { Tabs } from "expo-router";
import { CalendarClock, Compass, Gift, Heart, House } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/lib/theme";

/**
 * Navegación del cliente. En web esto era una barra inferior custom; acá usamos las tabs
 * nativas, que ya resuelven el área segura del iPhone, el gesto de volver y el estado activo.
 *
 * El portón de rol vive un nivel más arriba (en la pila), así protege también al detalle de
 * turno y al perfil, que no son tabs.
 */
export default function ClientTabsLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          // Alto explícito + padding: con el default las etiquetas de cinco tabs quedaban
          // pegadas al borde inferior y se cortaban en media letra.
          height: 62 + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600", marginTop: 2 },
        tabBarItemStyle: { paddingHorizontal: 2 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Inicio",
          tabBarIcon: ({ color, size }) => <House color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "Explorar",
          tabBarIcon: ({ color, size }) => <Compass color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="appointments"
        options={{
          title: "Turnos",
          tabBarIcon: ({ color, size }) => <CalendarClock color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="favorites"
        options={{
          title: "Favoritos",
          tabBarIcon: ({ color, size }) => <Heart color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="rewards"
        options={{
          title: "Premios",
          tabBarIcon: ({ color, size }) => <Gift color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
