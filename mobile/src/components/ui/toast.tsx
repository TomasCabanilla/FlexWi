import { CircleAlert, CircleCheck, Info } from "lucide-react-native";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./text";
import { colors, toastShadow } from "@/lib/theme";
import { cn } from "@/lib/utils";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  description?: string;
}

/**
 * Avisos efímeros — el reemplazo de `sonner` de la web.
 *
 * En web `toast.success()` se llamaba desde cualquier callback sin pasar por un hook. Para
 * no reescribir cada `onSuccess` de la app, se mantiene esa misma forma: el objeto `toast`
 * es un despachador de módulo que le habla al proveedor montado. Si todavía no montó (por
 * ejemplo, un error durante el arranque) el aviso se descarta en silencio en vez de tirar.
 */
let dispatch: ((t: Omit<ToastItem, "id">) => void) | null = null;

export const toast = {
  success: (message: string, description?: string) =>
    dispatch?.({ tone: "success", message, description }),
  error: (message: string, description?: string) =>
    dispatch?.({ tone: "error", message, description }),
  info: (message: string, description?: string) =>
    dispatch?.({ tone: "info", message, description }),
};

const ToastContext = createContext<typeof toast>(toast);
export const useToast = () => useContext(ToastContext);

const TONE: Record<
  ToastTone,
  { box: string; icon: React.ComponentType<{ size?: number; color?: string }>; color: string }
> = {
  success: { box: "border-success/30 bg-card", icon: CircleCheck, color: colors.success },
  error: { box: "border-destructive/30 bg-card", icon: CircleAlert, color: colors.destructive },
  info: { box: "border-border bg-card", icon: Info, color: colors.primary },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const push = useCallback((t: Omit<ToastItem, "id">) => {
    const id = nextId.current++;
    setItems((prev) => [...prev.slice(-2), { ...t, id }]);
    // Cuatro segundos: alcanza para leer dos líneas sin quedarse tapando la interfaz.
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4000);
  }, []);

  useEffect(() => {
    dispatch = push;
    return () => {
      dispatch = null;
    };
  }, [push]);

  const value = useMemo(() => toast, []);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport
        items={items}
        onDismiss={(id) => setItems((p) => p.filter((i) => i.id !== id))}
      />
    </ToastContext.Provider>
  );
}

/**
 * Los avisos van arriba y no abajo: abajo está la barra de tabs y, cuando hay formulario,
 * el teclado — el aviso quedaría tapado justo cuando más importa.
 */
function ToastViewport({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  const insets = useSafeAreaInsets();
  if (items.length === 0) return null;

  return (
    <View
      className="absolute inset-x-0 top-0 z-50 gap-2 px-4"
      // `pointerEvents` como prop quedo deprecada: va en el estilo, para que los toques
      // pasen a traves del contenedor y solo los tome la tarjeta del aviso.
      style={{ paddingTop: insets.top + 8, pointerEvents: "box-none" }}
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={() => onDismiss(item.id)} />
      ))}
    </View>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const slide = useRef(new Animated.Value(0)).current;
  const tone = TONE[item.tone];
  const Icon = tone.icon;

  useEffect(() => {
    Animated.spring(slide, {
      toValue: 1,
      // En web no existe el módulo de animaciones nativo.
      useNativeDriver: Platform.OS !== "web",
      damping: 18,
      stiffness: 180,
    }).start();
  }, [slide]);

  return (
    <Animated.View
      style={{
        opacity: slide,
        transform: [
          { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
        ],
        ...toastShadow,
      }}
    >
      <Pressable
        onPress={onDismiss}
        accessibilityRole="alert"
        className={cn("flex-row items-start gap-3 rounded-2xl border p-3.5", tone.box)}
      >
        <Icon size={19} color={tone.color} />
        <View className="min-w-0 flex-1">
          <Text variant="label" className="font-semibold">
            {item.message}
          </Text>
          {item.description ? (
            <Text variant="label" muted className="mt-0.5">
              {item.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}
