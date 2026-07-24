import { Response, Test } from 'supertest';

const TRANSPORT_ERRORS = /ECONNRESET|ECONNREFUSED|socket hang up|EPIPE|ETIMEDOUT/;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Ejecuta una request de supertest reintentando ante errores de TRANSPORTE (no de la app):
 * al disparar muchas requests concurrentes contra el server in-process, Node puede resetear
 * alguna conexión (ECONNRESET) antes de llegar a la app. El reintento es seguro porque la
 * request reseteada nunca llegó al backend; la lógica de negocio (EXCLUDE) no se ve afectada.
 */
export async function resilient(makeReq: () => Test, retries = 3): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await makeReq();
    } catch (e) {
      const message = String((e as Error)?.message ?? e);
      if (attempt < retries && TRANSPORT_ERRORS.test(message)) {
        await sleep(25 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
}
