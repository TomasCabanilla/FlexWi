import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureValidationAndFilters } from '../../src/common/bootstrap/configure-app';

/**
 * Boota la app para e2e con la MISMA config de validación/filtros que producción.
 * El rate-limit se desactiva en test vía skipIf (NODE_ENV==='test') en el ThrottlerModule,
 * así los tests funcionales no chocan con los límites por-ruta.
 */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureValidationAndFilters(app);
  await app.init();
  return app;
}
