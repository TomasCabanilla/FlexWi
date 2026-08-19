import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { Text } from "./text";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Segundos que quedan hasta `deadline`, nunca negativo. */
function secondsLeft(deadline: Date): number {
  return Math.max(0, Math.round((deadline.getTime() - Date.now()) / 1000));
}

function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Cuenta regresiva circular.
 *
 * El flujo de FlexWi es a contrarreloj en dos tramos: el profesional tiene una ventana para
 * elegir dónde atender, y el cliente otra para aceptar ese lugar. Mostrar sólo una fecha
 * límite ("vence 15:42") obliga a hacer la cuenta mentalmente; el anillo que se vacía dice
 * de un vistazo cuánto queda y si hay que apurarse.
 *
 * El color acompaña la urgencia: normal hasta el último cuarto, ámbar en el último cuarto,
 * rojo en el último minuto. Cuando llega a cero avisa una sola vez con `onExpire`, para que
 * la pantalla vuelva a pedir el turno y muestre el estado real del servidor.
 */
export function Countdown({
  deadline,
  /** Duración total de la ventana, para saber qué fracción queda. */
  totalSeconds,
  label = "Tenés tiempo",
  size = 96,
  onExpire,
}: {
  deadline: string | Date;
  totalSeconds?: number;
  label?: string;
  size?: number;
  onExpire?: () => void;
}) {
  const target = typeof deadline === "string" ? new Date(deadline) : deadline;
  const [left, setLeft] = useState(() => secondsLeft(target));
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
    setLeft(secondsLeft(target));

    const id = setInterval(() => {
      const next = secondsLeft(target);
      setLeft(next);
      if (next === 0 && !firedRef.current) {
        firedRef.current = true;
        onExpire?.();
      }
    }, 1000);

    return () => clearInterval(id);
    // El objetivo se compara por instante: una fecha nueva con el mismo valor no reinicia.
  }, [target.getTime(), onExpire]);

  // Sin total explícito, se toma lo que quedaba al montar para que el anillo arranque lleno.
  const totalRef = useRef(totalSeconds ?? Math.max(left, 1));
  const total = totalSeconds ?? totalRef.current;
  const fraction = Math.min(1, Math.max(0, left / Math.max(total, 1)));

  const urgent = left <= 60;
  const warning = !urgent && fraction <= 0.25;
  const ring = urgent ? colors.destructive : warning ? colors.warning : colors.primary;

  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <View className="items-center gap-1.5">
      <View style={{ width: size, height: size }} className="items-center justify-center">
        <Svg width={size} height={size} style={{ position: "absolute" }}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.border}
            strokeWidth={stroke}
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={ring}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - fraction)}
            // Arranca arriba y se vacía en sentido horario, como cualquier reloj.
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>

        <View className="items-center">
          <Text style={{ fontSize: size * 0.26, color: ring }} className="font-bold tabular-nums">
            {mmss(left)}
          </Text>
          <Text className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">
            min : seg
          </Text>
        </View>
      </View>

      <Text
        variant="label"
        className={cn("font-semibold", urgent ? "text-destructive" : "text-muted-foreground")}
      >
        {left === 0 ? "Se acabó el tiempo" : label}
      </Text>
    </View>
  );
}
