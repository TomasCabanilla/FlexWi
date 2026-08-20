import { Platform } from "react-native";

/**
 * Tokens de color en TypeScript.
 *
 * NativeWind resuelve los colores de `className`, pero muchas APIs nativas (íconos de
 * lucide, `ActivityIndicator`, `tabBarActiveTintColor`, sombras) piden un string de color
 * como prop. Sin este archivo esos valores quedan como hex sueltos repartidos por las
 * pantallas y se desincronizan de tailwind.config.js a la primera que alguien toque la
 * paleta. Acá viven una sola vez, con los mismos valores.
 */
export const colors = {
  background: "#FBFAF7",
  foreground: "#131319",
  card: "#FFFFFF",
  primary: "#4749B7",
  primaryForeground: "#FFFFFF",
  secondary: "#F3F2F5",
  secondaryForeground: "#2C2A33",
  muted: "#F4F3F0",
  mutedForeground: "#6B6975",
  accent: "#EEEDFA",
  accentForeground: "#3A3894",
  destructive: "#D01A34",
  success: "#007E48",
  successForeground: "#005730",
  warning: "#C77000",
  warningForeground: "#733E00",
  border: "#E5E2DB",
  input: "#DCD8D0",
  placeholder: "#918F9B",
} as const;

/**
 * Fábrica de sombras multiplataforma.
 *
 * Las tres plataformas piden cosas distintas para lo mismo: iOS usa las props `shadow*`,
 * Android sólo entiende `elevation`, y react-native-web deprecó `shadow*` a favor de
 * `boxShadow` de CSS. Declarar las tres formas a mano en cada componente es cómo terminan
 * desalineadas; acá se calculan de un único juego de parámetros.
 */
function shadow(opts: {
  y: number;
  blur: number;
  opacity: number;
  elevation: number;
  color?: string;
}) {
  const { y, blur, opacity, elevation, color = "#2A2836" } = opts;

  if (Platform.OS === "web") {
    // `boxShadow` toma el color con alfa; las props shadow* lo separan en color + opacidad.
    const alpha = Math.round(opacity * 255)
      .toString(16)
      .padStart(2, "0");
    return { boxShadow: `0px ${y}px ${blur}px ${color}${alpha}` } as const;
  }

  return {
    shadowColor: color,
    shadowOpacity: opacity,
    shadowRadius: blur,
    shadowOffset: { width: 0, height: y },
    elevation,
  } as const;
}

/**
 * Sombra de tarjeta.
 *
 * En web se usan DOS capas: una corta y opaca que define el canto (lo que en papel sería el
 * grosor de la hoja) y una difusa que da la altura. Una sola capa difusa es lo que hace que
 * una interfaz se vea "plana y barata"; el canto es lo que la hace ver impresa.
 */
export const cardShadow =
  Platform.OS === "web"
    ? ({ boxShadow: "0 1px 2px rgba(42,40,54,.05), 0 6px 16px -6px rgba(42,40,54,.10)" } as const)
    : shadow({ y: 4, blur: 12, opacity: 0.06, elevation: 2 });

/** Barra de acción fija al pie: la sombra sube, por eso el desplazamiento es negativo. */
export const floatShadow = shadow({ y: -4, blur: 20, opacity: 0.12, elevation: 12 });

/** Elemento flotante por encima de todo (avisos, pines del mapa, botón de lista/mapa). */
export const toastShadow = shadow({ y: 6, blur: 18, opacity: 0.14, elevation: 8 });

/** Pastilla activa de un control segmentado: apenas se levanta del riel. */
export const segmentShadow = shadow({ y: 2, blur: 6, opacity: 0.08, elevation: 1 });

/** Puntitos del carrusel: sombra dura para que se lean sobre una foto clara. */
export const dotShadow = shadow({ y: 0, blur: 3, opacity: 0.4, elevation: 0, color: "#000000" });
