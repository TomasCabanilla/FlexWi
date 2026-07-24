import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from '../filters/all-exceptions.filter';
import { PrismaExceptionFilter } from '../filters/prisma-exception.filter';

/**
 * Configuración de seguridad a nivel request compartida por el bootstrap (main.ts) y los
 * tests e2e: el ValidationPipe global exacto de CLAUDE.md §4 y los filtros de excepción.
 * Tenerlo en un solo lugar evita que los tests corran sin la misma validación que producción.
 */
export function configureValidationAndFilters(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter(), new PrismaExceptionFilter());
}
