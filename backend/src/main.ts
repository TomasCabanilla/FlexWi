import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { assertExcludeConstraints } from './common/bootstrap/assert-exclude-constraints';
import { configureValidationAndFilters } from './common/bootstrap/configure-app';
import { PrismaService } from './prisma/prisma.service';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  // rawBody: true → el webhook de MP puede verificar la firma sobre el body crudo.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const config = app.get(ConfigService);

  // Límite de tamaño de body (anti-DoS por payload grande). rawBody se mantiene.
  app.useBodyParser('json', { limit: '256kb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '256kb' });

  // Seguridad (CLAUDE.md §4)
  app.use(helmet());
  app.enableCors({
    origin: config.get<string[]>('cors.origins') ?? [],
    credentials: true,
  });

  // ValidationPipe global (CLAUDE.md §4) + filtros (Prisma 23P01 → 409). Compartido con e2e.
  configureValidationAndFilters(app);
  app.enableShutdownHooks();

  // Red de seguridad: la app no arranca sin las constraints EXCLUDE (CLAUDE.md §5).
  await assertExcludeConstraints(app.get(PrismaService));

  // Swagger en /docs (apagado en producción para no exponer el schema).
  if (config.get<string>('nodeEnv') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('FlexWi API')
      .setDescription('Marketplace de tres lados — dueños, profesionales y clientes')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }

  const port = config.get<number>('port') ?? 3000;
  await app.listen(port);
  logger.log(`FlexWi API escuchando en http://localhost:${port} — docs en /docs`);
}

void bootstrap();
