import type { StartedTestContainer } from 'testcontainers';

export default async function globalTeardown(): Promise<void> {
  const container = (globalThis as unknown as { __PG_CONTAINER__?: StartedTestContainer })
    .__PG_CONTAINER__;
  if (container) {
    await container.stop();
  }
}
