import { X } from "lucide-react-native";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { APP_MAX_WIDTH } from "@/components/web-frame";
import { Button } from "./button";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";

/**
 * Hoja inferior — el reemplazo nativo del `<Dialog>` de la web.
 *
 * En un teléfono un diálogo centrado queda lejos del pulgar y el teclado lo tapa. La hoja
 * sube desde abajo, deja el contenido a mano y se cierra deslizando el pulgar hasta el
 * fondo oscuro. Es el patrón que la gente ya conoce de las apps del sistema.
 *
 * El alto es `maxHeight` en vez de fijo: una hoja con dos campos no tiene por qué ocupar
 * media pantalla, y una con una lista larga tiene que poder crecer y scrollear.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  /** Fracción de alto máximo de la pantalla (0–1). */
  maxHeightRatio = 0.9,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeightRatio?: number;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  // El tope va en píxeles, no en "90%": un porcentaje se resuelve contra la altura del
  // padre, y el contenedor de la hoja tiene alto automático — así que el porcentaje no se
  // aplicaba, el panel crecía sin límite y la barra de acción quedaba fuera de la pantalla.
  // Ese era el bug de "no puedo llegar a Duración / ¿Desde dónde vas?".
  const maxHeight = Math.round(windowHeight * maxHeightRatio);

  return (
    <Modal
      visible={open}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View className="flex-1 items-center justify-end">
        {/* Fondo: cierra al tocar. `absolute` para que no empuje el layout de la hoja. */}
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          className="absolute inset-0 bg-foreground/40"
          accessibilityLabel="Cerrar"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          // El Modal de react-native-web se monta en la raíz del documento, fuera del marco
          // de la app. Sin este tope, en un monitor la hoja se estiraba a 1900px y las
          // pastillas de día quedaban gigantes. En un teléfono el tope nunca se alcanza.
          style={{ width: "100%", maxWidth: APP_MAX_WIDTH }}
        >
          <View className="rounded-t-[22px] border-t border-border bg-card" style={{ maxHeight }}>
            {/* Agarradera: la señal visual de "esto se arrastra/se cierra". */}
            <View className="items-center pb-1 pt-2.5">
              <View className="h-1 w-10 rounded-full bg-border" />
            </View>

            {title ? (
              <View className="flex-row items-start gap-3 px-5 pb-3 pt-1">
                <View className="min-w-0 flex-1 gap-1">
                  <Text variant="title">{title}</Text>
                  {description ? (
                    <Text variant="body" muted>
                      {description}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Cerrar"
                  className="size-9 items-center justify-center rounded-full bg-muted"
                >
                  <X size={17} color={colors.mutedForeground} />
                </Pressable>
              </View>
            ) : null}

            {/* `flexShrink: 1` + `minHeight: 0` es lo que deja que el área de scroll ceda
                  espacio a la barra de acción. Sin eso el contenido la desborda y las últimas
                  secciones quedan tapadas sin forma de alcanzarlas. */}
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="px-5 pb-5"
              style={{ flexShrink: 1, minHeight: 0 }}
              showsVerticalScrollIndicator
            >
              {children}
            </ScrollView>

            {footer ? (
              <View
                className="gap-2 border-t border-border px-5 pt-3"
                style={{ paddingBottom: Math.max(insets.bottom, 14) }}
              >
                {footer}
              </View>
            ) : (
              <View style={{ height: Math.max(insets.bottom, 14) }} />
            )}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/**
 * Confirmación destructiva. En web era un `AlertDialog`; acá el mismo contrato mínimo:
 * un título que dice qué va a pasar y dos salidas claras.
 */
export function ConfirmSheet({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  destructive,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description}>
      <View className="gap-2.5 pt-1">
        <Button
          variant={destructive ? "destructive" : "default"}
          size="lg"
          loading={loading}
          onPress={onConfirm}
        >
          {confirmLabel}
        </Button>
        <Button variant="ghost" size="lg" onPress={onClose} disabled={loading}>
          Cancelar
        </Button>
      </View>
    </Sheet>
  );
}

/** Fila tocable dentro de una hoja: la unidad de las listas de opciones. */
export function SheetRow({
  children,
  onPress,
  selected,
  className,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  selected?: boolean;
  className?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={cn(
        "flex-row items-center gap-3 rounded-xl border px-3.5 py-3",
        selected ? "border-primary bg-accent" : "border-border bg-card",
        className,
      )}
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
    >
      {children}
    </Pressable>
  );
}
