import { ClientLevel, RewardType } from '@prisma/client';

/**
 * Tabla de premios por defecto de la ruleta (PROVISORIO). Reglas de seguridad legal/economía:
 *  - TODO giro gana algo (no hay "no premio") → no hay alea que asigne un premio escaso
 *    (mitiga la clasificación como sorteo/juego de azar en Argentina).
 *  - Sin premios en efectivo: solo descuentos/servicio (RewardType ya es cash-free).
 *  - EV por giro (Σ peso_i·valor_i / Σ peso) DEBE ser menor al costo del giro en ARS
 *    (spinCostPoints · pointValueArs) para que la casa tenga ventaja y la ruleta consuma
 *    pasivo en vez de crearlo. WheelService valida esto al sortear (loguea si se viola).
 */
export interface WheelPrize {
  label: string;
  prizeType: RewardType;
  /** Valor del premio en ARS (descuento fijo, o tope/valor del beneficio). */
  prizeValueArs: number;
  /** Peso relativo para el sorteo (no necesita sumar 100). */
  weight: number;
}

export const DEFAULT_WHEEL_PRIZES: WheelPrize[] = [
  { label: 'ARS 200 de descuento', prizeType: RewardType.DISCOUNT_FIXED, prizeValueArs: 200, weight: 55 },
  { label: 'ARS 400 de descuento', prizeType: RewardType.DISCOUNT_FIXED, prizeValueArs: 400, weight: 30 },
  { label: 'ARS 1.000 de descuento', prizeType: RewardType.DISCOUNT_FIXED, prizeValueArs: 1000, weight: 12 },
  { label: 'Servicio extra gratis', prizeType: RewardType.FREE_SERVICE, prizeValueArs: 3000, weight: 3 },
];

const TIER_ORDER: ClientLevel[] = [
  ClientLevel.BRONZE,
  ClientLevel.SILVER,
  ClientLevel.GOLD,
  ClientLevel.PLATINUM,
];

/** Nivel a partir de la cantidad de turnos completados (ventana móvil de 12 meses). */
export function levelForCompletedCount(
  count: number,
  thresholds: { SILVER: number; GOLD: number; PLATINUM: number },
): ClientLevel {
  if (count >= thresholds.PLATINUM) return ClientLevel.PLATINUM;
  if (count >= thresholds.GOLD) return ClientLevel.GOLD;
  if (count >= thresholds.SILVER) return ClientLevel.SILVER;
  return ClientLevel.BRONZE;
}

/** ¿`a` es un nivel estrictamente superior a `b`? (para detectar level-up). */
export function isHigherLevel(a: ClientLevel, b: ClientLevel): boolean {
  return TIER_ORDER.indexOf(a) > TIER_ORDER.indexOf(b);
}
