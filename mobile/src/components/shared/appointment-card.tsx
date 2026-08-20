import { useEffect, useState } from "react";
import { ChevronRight, Clock, MapPin, TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { StatusBadge, appointmentMeta } from "@/components/shared/status-badge";
import { PressableCard } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMoney } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { Appointment } from "@/lib/api/types";

/** Debajo de esto la ventana para responder se vuelve el dato más importante de la fila. */
const URGENTE_MIN = 60;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function minutosRestantes(deadline?: string | null): number | null {
  if (!deadline) return null;
  const t = new Date(deadline).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((t - Date.now()) / 60000);
}

/** "23 min" / "1 h 40 m" / "vencido". Texto corto: va dentro de una pastilla. */
function textoRestante(min: number): string {
  if (min <= 0) return "vencido";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} m`;
}

/**
 * Bloque de fecha tipo calendario.
 *
 * Una lista de turnos se escanea por fecha, no por nombre: con la fecha embutida en una línea
 * de texto gris hay que leer fila por fila. El número grande a la izquierda deja ver "cuándo"
 * de un vistazo, que es como funcionan las apps de reservas.
 */
export function BloqueFecha({ date, destacado }: { date: Date; destacado: boolean }) {
  return (
    <View
      className={
        destacado
          ? "w-14 items-center justify-center rounded-2xl bg-primary py-2"
          : "w-14 items-center justify-center rounded-2xl bg-muted py-2"
      }
    >
      <Text
        className={
          destacado
            ? "text-[20px] font-bold leading-none tabular-nums text-primary-foreground"
            : "text-[20px] font-bold leading-none tabular-nums text-foreground"
        }
      >
        {date.getDate()}
      </Text>
      <Text
        className={
          destacado
            ? "mt-0.5 text-[11px] font-semibold uppercase text-primary-foreground"
            : "mt-0.5 text-[11px] font-semibold uppercase text-muted-foreground"
        }
      >
        {MESES[date.getMonth()]}
      </Text>
    </View>
  );
}

/**
 * Fila de turno, compartida por el listado del cliente y el del profesional.
 *
 * Las dos pantallas mostraban lo mismo con distinta calidad y cada una con su propio armado.
 * Lo que cambia entre roles es sólo el título (con quién es el turno) y si hay una ventana de
 * respuesta corriendo, así que eso entra por props y el resto se resuelve una sola vez.
 */
export function AppointmentCard({
  appt,
  title,
  subtitle,
  deadline,
  onPress,
}: {
  appt: Appointment;
  /** Con quién es el turno: el profesional para el cliente, el cliente para el profesional. */
  title: string;
  /** Línea secundaria propia de cada rol (servicios, local, etc.). */
  subtitle?: string;
  /** Ventana para responder. Si corre y está por vencer, manda sobre todo lo demás. */
  deadline?: string | null;
  onPress: () => void;
}) {
  const start = new Date(appt.startDatetime);
  const esHoy = start.toDateString() === new Date().toDateString();

  // Se recalcula solo: una cuenta regresiva que no baja miente sobre el tiempo que queda.
  const [restante, setRestante] = useState(() => minutosRestantes(deadline));
  useEffect(() => {
    if (!deadline) return;
    setRestante(minutosRestantes(deadline));
    const id = setInterval(() => setRestante(minutosRestantes(deadline)), 30_000);
    return () => clearInterval(id);
  }, [deadline]);

  const urgente = restante !== null && restante <= URGENTE_MIN;
  const hora = new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(start);

  return (
    <PressableCard
      onPress={onPress}
      accessibilityLabel={`Turno con ${title}`}
      className={urgente ? "gap-3 border-warning/50 bg-warning/5 p-4" : "gap-3 p-4"}
    >
      <View className="flex-row items-center gap-3">
        <BloqueFecha date={start} destacado={esHoy} />

        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row items-center gap-2">
            <Text variant="heading" numberOfLines={1} className="flex-1">
              {title}
            </Text>
            <StatusBadge map={appointmentMeta} value={appt.status} />
          </View>

          <View className="flex-row items-center gap-1.5">
            <Clock size={12} color={colors.mutedForeground} />
            <Text variant="label" muted numberOfLines={1} className="flex-1">
              {esHoy ? "Hoy" : ""} {hora} · {appt.totalDurationMin} min
            </Text>
            <Text variant="label" className="font-bold tabular-nums">
              {formatMoney(appt.totalAmount)}
            </Text>
          </View>

          {appt.proposedVenue ? (
            <View className="flex-row items-center gap-1.5">
              <MapPin size={12} color={colors.mutedForeground} />
              <Text variant="label" muted numberOfLines={1} className="flex-1">
                {appt.proposedVenue.name}
              </Text>
            </View>
          ) : subtitle ? (
            <Text variant="label" muted numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <ChevronRight size={18} color={colors.mutedForeground} />
      </View>

      {/* La ventana de respuesta, cuando corre. Antes el orden de la lista dependía del
          vencimiento pero el vencimiento no se mostraba: se ordenaba por un dato invisible. */}
      {restante !== null ? (
        <View
          className={
            urgente
              ? "flex-row items-center gap-1.5 rounded-xl bg-warning/20 px-3 py-2"
              : "flex-row items-center gap-1.5 rounded-xl bg-muted px-3 py-2"
          }
        >
          {urgente ? (
            <TriangleAlert size={13} color={colors.warningForeground} />
          ) : (
            <Clock size={13} color={colors.mutedForeground} />
          )}
          <Text
            variant="label"
            className={urgente ? "flex-1 font-semibold text-warning-foreground" : "flex-1"}
          >
            {restante <= 0
              ? "La ventana para responder venció"
              : `Te quedan ${textoRestante(restante)} para responder`}
          </Text>
        </View>
      ) : null}
    </PressableCard>
  );
}
