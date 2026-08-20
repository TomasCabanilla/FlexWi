import { View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { Text } from "@/components/ui/text";
import { colors } from "@/lib/theme";

/**
 * Flexi — la mascota de FlexWi, portada del SVG de la web a react-native-svg.
 *
 * Es un pin de mapa con cara. El pin es el símbolo universal de "un lugar", y la app es
 * exactamente eso: encontrar un lugar donde trabajar o donde te atiendan. La "ventanita"
 * que todo pin tiene es donde vive la cara, así que la mascota y el ícono funcional son la
 * misma pieza — Flexi no decora, hace de marcador en el mapa.
 *
 * `occupied` llena la ventanita = espacio tomado; vacía = libre. El estado del personaje es
 * el estado del negocio, no un adorno.
 *
 * Diferencia con la web: allá el cuerpo tomaba `currentColor` y la cara una variable CSS.
 * En RN no hay herencia de color ni variables, así que ambos entran como props explícitas.
 */
export type FlexiMood = "hola" | "duerme" | "busca" | "festeja" | "piensa";

export function Flexi({
  mood = "hola",
  occupied = false,
  size = 28,
  color = colors.primary,
  faceColor = "#FFFFFF",
}: {
  mood?: FlexiMood;
  occupied?: boolean;
  /** Alto en px; el ancho sale del viewBox 32×40. */
  size?: number;
  color?: string;
  faceColor?: string;
}) {
  const face = occupied ? color : faceColor;
  const ink = occupied ? faceColor : color;

  const stroke = {
    stroke: ink,
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };

  return (
    <Svg width={(size * 32) / 40} height={size} viewBox="0 0 32 40" fill="none">
      {/* Cuerpo: gota de pin. Termina en punta porque señala un lugar real en el mapa. */}
      <Path
        d="M16 39.2S3.2 23.6 3.2 15.4a12.8 12.8 0 1 1 25.6 0c0 8.2-12.8 23.8-12.8 23.8Z"
        fill={color}
      />

      {/* La ventanita del pin = la cara. Llena cuando el espacio está tomado. */}
      <Circle cx="16" cy="15" r="8.6" fill={face} opacity={occupied ? 0.42 : 1} />

      {mood === "hola" ? (
        <G>
          <Circle cx="12.6" cy="13.4" r="1.75" fill={ink} />
          <Circle cx="19.4" cy="13.4" r="1.75" fill={ink} />
          <Path d="M12.7 17c1 1.5 2.1 2.2 3.3 2.2s2.3-.7 3.3-2.2" {...stroke} />
        </G>
      ) : null}

      {mood === "duerme" ? (
        <G>
          <Path d="M11 13.1c.5.9 1.1 1.4 1.7 1.4s1.2-.5 1.7-1.4" {...stroke} />
          <Path d="M17.6 13.1c.5.9 1.1 1.4 1.7 1.4s1.2-.5 1.7-1.4" {...stroke} />
          <Path d="M14.5 18h3" {...stroke} />
          {/* Las zzz solo tienen sentido dormido, y van sobre el cuerpo, no sobre la cara. */}
          <G
            stroke={color}
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            <Path d="M23.4 7.2h3l-3 3.4h3" />
            <Path d="M28.2 2.6h2.2v2.5h2.2" />
          </G>
        </G>
      ) : null}

      {mood === "busca" ? (
        <G>
          {/* Mirando al costado: "buscamos y no encontramos nada". */}
          <Circle cx="13.7" cy="13.4" r="1.75" fill={ink} />
          <Circle cx="20.3" cy="13.4" r="1.75" fill={ink} />
          <Path d="M13.9 18.2c.9-.8 2-1.1 3-.9" {...stroke} />
        </G>
      ) : null}

      {mood === "festeja" ? (
        <G>
          <Path d="M11 14c.5-1 1.1-1.6 1.7-1.6s1.2.6 1.7 1.6" {...stroke} />
          <Path d="M17.6 14c.5-1 1.1-1.6 1.7-1.6s1.2.6 1.7 1.6" {...stroke} />
          <Path d="M12.2 16.6c1.1 2.1 2.4 3.1 3.8 3.1s2.7-1 3.8-3.1" {...stroke} />
        </G>
      ) : null}

      {mood === "piensa" ? (
        <G>
          <Circle cx="12.6" cy="13.4" r="1.75" fill={ink} />
          <Path d="M18 13.4h2.9" {...stroke} />
          <Path d="M13.7 17.9c1.2-.6 2.5-.6 3.7 0" {...stroke} />
        </G>
      ) : null}
    </Svg>
  );
}

/** Logo: Flexi + el nombre. Cabeceras y cualquier lugar donde firme la app. */
export function FlexiLogo({ size = 26, showName = true }: { size?: number; showName?: boolean }) {
  return (
    <View className="flex-row items-center gap-2">
      <Flexi size={size} />
      {showName ? (
        <Text className="text-[17px] font-bold tracking-tighter text-foreground">FlexWi</Text>
      ) : null}
    </View>
  );
}
