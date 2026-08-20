// Cota superior (~1 año) para que una TTL mal configurada no desborde a un vencimiento ~Infinito.
const MAX_DURATION_MS = 366 * 86_400_000;

/** Parsea duraciones tipo "15m", "30d", "3600s" o un número (ms) a milisegundos (acotado). */
export function parseDurationMs(value: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/.exec(String(value).trim());
  if (!match) {
    const n = Number(value);
    if (!Number.isNaN(n)) return Math.min(n, MAX_DURATION_MS);
    throw new Error(`Duración inválida: ${value}`);
  }
  const n = Number(match[1]);
  const mult: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Math.min(n * mult[match[2]], MAX_DURATION_MS);
}
