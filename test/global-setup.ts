import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';

/**
 * Levanta un Postgres efímero (Testcontainers) UNA vez para todos los e2e, le aplica
 * TODAS las migraciones —incluida la de concurrencia con las constraints EXCLUDE— y
 * expone su DATABASE_URL. Sin esa constraint, el test de concurrencia daría falso verde
 * (CLAUDE.md §8). Imagen postgres:16 → trae btree_gist.
 */
export default async function globalSetup(): Promise<void> {
  const container = await new GenericContainer('postgres:16-alpine')
    .withEnvironment({
      POSTGRES_USER: 'test',
      POSTGRES_PASSWORD: 'test',
      POSTGRES_DB: 'flexwi_test',
    })
    .withExposedPorts(5432)
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
    .start();

  // connection_limit acota el pool por PrismaClient: con varias suites + clients no se agota
  // el max_connections del contenedor (evita fallos transitorios bajo carga).
  const url = `postgresql://test:test@${container.getHost()}:${container.getMappedPort(
    5432,
  )}/flexwi_test?schema=public&connection_limit=10`;

  process.env.DATABASE_URL = url;

  // Aplica 0001_init + 0002_concurrency (EXCLUDE) vía migrate deploy.
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });

  writeFileSync(join(__dirname, '.e2e-db-url'), url, 'utf8');
  (globalThis as unknown as { __PG_CONTAINER__?: StartedTestContainer }).__PG_CONTAINER__ =
    container;

  // eslint-disable-next-line no-console
  console.log('\n[e2e] Postgres listo + migraciones aplicadas (incluye constraints EXCLUDE)\n');
}
