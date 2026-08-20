import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Corre en cada worker antes de los specs: fija NODE_ENV=test (ConfigModule carga
// .env.test) y la DATABASE_URL del contenedor levantado en global-setup.
process.env.NODE_ENV = 'test';
try {
  const url = readFileSync(join(__dirname, '.e2e-db-url'), 'utf8').trim();
  if (url) {
    process.env.DATABASE_URL = url;
  }
} catch {
  // global-setup no corrió (p.ej. contexto unitario): se ignora.
}
