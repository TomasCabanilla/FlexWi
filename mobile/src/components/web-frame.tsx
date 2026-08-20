import { Platform, View, useWindowDimensions } from "react-native";

/** Ancho máximo de la columna en escritorio: el de un teléfono grande. */
export const APP_MAX_WIDTH = 460;
/** Debajo de esto el navegador ya es angosto y no hace falta encuadrar nada. */
const FRAME_BREAKPOINT = 640;

/**
 * Encuadre de la versión web.
 *
 * Toda la interfaz está diseñada para el pulgar: alturas de 44px, barra de tabs abajo, hojas
 * que suben desde el borde inferior. Estirada a 1920px de ancho eso no se rompe, pero se ve
 * mal — líneas de texto larguísimas y una barra de navegación de un metro.
 *
 * Así que en pantallas anchas la app vive en una columna del ancho de un teléfono, centrada
 * sobre un fondo neutro. En mobile y tablet angosta el componente no hace nada: devuelve los
 * hijos tal cual, sin agregar una vista de más al árbol nativo.
 */
export function WebFrame({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();

  if (Platform.OS !== "web" || width < FRAME_BREAKPOINT) {
    return <>{children}</>;
  }

  return (
    <View className="flex-1 items-center bg-muted">
      <View
        className="flex-1 overflow-hidden border-x border-border bg-background"
        style={{ width: APP_MAX_WIDTH, maxWidth: "100%" }}
      >
        {children}
      </View>
    </View>
  );
}
