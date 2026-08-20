import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configuration } from './configuration';
import { validateEnv } from './env.validation';

/**
 * Config global. Carga el archivo .env apropiado según NODE_ENV, valida con zod
 * (fail-fast) y expone la config tipada en namespaces (configuration.ts).
 *
 * Nota: dotenv NO sobreescribe variables ya presentes en process.env, así que en
 * e2e la DATABASE_URL del contenedor (seteada antes del boot) gana sobre .env.test.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test'] : ['.env'],
      validate: validateEnv,
      load: [configuration],
    }),
  ],
})
export class AppConfigModule {}
