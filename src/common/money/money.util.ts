import { Decimal } from 'decimal.js';

/**
 * Política de redondeo de dinero (CLAUDE.md §6 — reglas exactas).
 *
 * Convención del proyecto (PROVISORIA, a confirmar contra el sandbox de MP):
 *   - Todo monto se redondea a 2 decimales con HALF_UP (redondeo comercial).
 *   - La comisión (application_fee) se redondea primero; el neto al vendedor es el
 *     residual: net = gross - fee - gatewayFee. Así el split reconcilia 1:1.
 *   - NUNCA usar float de JS para dinero: Decimal de punta a punta.
 */
Decimal.set({ rounding: Decimal.ROUND_HALF_UP });

const TWO_DP = 2;

export type Money = Decimal;

export function money(value: Decimal.Value): Money {
  return new Decimal(value);
}

/** Redondea a 2 decimales (HALF_UP). */
export function round2(value: Decimal.Value): Money {
  return new Decimal(value).toDecimalPlaces(TWO_DP);
}

/**
 * Comisión de plataforma = gross * rate, redondeada a 2 decimales.
 * @param gross monto bruto del servicio
 * @param rate  tasa (ej 0.15 = 15%), Decimal(5,4)
 */
export function platformCommission(gross: Decimal.Value, rate: Decimal.Value): Money {
  return round2(new Decimal(gross).mul(rate));
}

/**
 * Neto al vendedor = gross - platformFee - gatewayFee (el residual absorbe el redondeo).
 */
export function netToSeller(
  gross: Decimal.Value,
  platformFee: Decimal.Value,
  gatewayFee: Decimal.Value = 0,
): Money {
  return round2(new Decimal(gross).sub(platformFee).sub(gatewayFee));
}

export function toFixed2(value: Decimal.Value): string {
  return round2(value).toFixed(TWO_DP);
}
