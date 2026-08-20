/**
 * Errores TRANSITORIOS de Postgres bajo concurrencia: deadlock (40P01) y serialization
 * failure (40001), que Prisma puede envolver como P2034. NO incluye 23P01 (violación de
 * EXCLUDE), que es un conflicto DEFINITIVO de slot → 409, nunca se reintenta.
 *
 * Las constraints EXCLUDE con GiST pueden producir un deadlock (en vez de 23P01) cuando varias
 * transacciones insertan rangos solapados a la vez. Reintentar resuelve la carrera: el perdedor
 * termina obteniendo 23P01 (slot tomado) → 409.
 */
export function isTransientDbConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string } | null)?.code ?? '';
  const meta = (error as { meta?: { code?: string; message?: string } } | null)?.meta;
  const haystack = `${message} ${code} ${meta?.code ?? ''} ${meta?.message ?? ''}`;
  return /40P01|40001|deadlock|could not serialize/i.test(haystack) || haystack.includes('P2034');
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Reintenta `fn` ante errores transitorios (deadlock/serialization), con backoff chico. */
export async function retryOnTransient<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (!isTransientDbConflict(e)) {
        throw e;
      }
      await sleep(10 * (i + 1));
    }
  }
  throw lastError;
}
