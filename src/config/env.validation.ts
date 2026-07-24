import { z } from 'zod';

/**
 * Esquema de variables de entorno (CLAUDE.md §4: config con validación, fail-fast).
 * Se valida al boot vía ConfigModule.forRoot({ validate }). Si falta o es inválida
 * una clave, la app NO levanta y muestra exactamente qué falló.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // Base de datos
  DATABASE_URL: z.string().min(1),

  // JWT (access corto + refresh rotado; en DB solo el hash). Secretos >=32 chars
  // (HS256: un secreto corto es forjeable offline). Generar: openssl rand -base64 48
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().min(1).default('15m'),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_REFRESH_TTL: z.string().min(1).default('30d'),

  // Pepper para el HMAC de tokens opacos (refresh/verificación/reset) en reposo.
  AUTH_TOKEN_PEPPER: z.string().min(32),

  // URL pública del front (links de verificación/reset en emails). En prod debe ser https.
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),

  // Argon2id
  ARGON2_MEMORY_COST: z.coerce.number().int().positive().default(19456),
  ARGON2_TIME_COST: z.coerce.number().int().positive().default(2),
  ARGON2_PARALLELISM: z.coerce.number().int().positive().default(1),

  // CORS / Throttler
  CORS_ORIGINS: z.string().default(''),
  THROTTLE_TTL: z.coerce.number().int().positive().default(60),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),

  // Mercado Pago
  MP_ACCESS_TOKEN: z.string().min(1),
  MP_CLIENT_ID: z.string().min(1),
  MP_CLIENT_SECRET: z.string().min(1),
  MP_WEBHOOK_SECRET: z.string().min(1),
  MP_PLATFORM_FEE_DEFAULT: z.coerce.number().min(0).max(1).default(0.15),

  // Cifrado en reposo (AES-256-GCM a nivel app)
  ENCRYPTION_KEY: z.string().min(1),
  ENCRYPTION_KEY_ID: z.string().min(1).default('v1'),

  // Storage privado (S3 / R2)
  STORAGE_PROVIDER: z.enum(['s3', 'r2']).default('s3'),
  STORAGE_BUCKET: z.string().min(1),
  STORAGE_REGION: z.string().min(1).default('us-east-1'),
  STORAGE_ACCESS_KEY_ID: z.string().min(1),
  STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
  STORAGE_ENDPOINT: z.string().default(''),
  // Cota superior: una URL firmada con TTL de horas/días amplía la ventana de fuga.
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().max(3600).default(300),

  // Firebase Cloud Messaging (opcional hasta cablear notificaciones)
  FIREBASE_PROJECT_ID: z.string().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().default(''),
  FIREBASE_PRIVATE_KEY: z.string().default(''),

  // Zona horaria por defecto
  DEFAULT_TIMEZONE: z.string().min(1).default('America/Argentina/Buenos_Aires'),

  // Negocio (PROVISORIO — a confirmar por chat, CLAUDE.md §10)
  APPT_PRO_RESPONSE_TTL_MIN: z.coerce.number().int().positive().default(30),
  APPT_CLIENT_RESPONSE_TTL_MIN: z.coerce.number().int().positive().default(15),
  HOLD_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  APPT_MAX_RENEGOTIATION_ROUNDS: z.coerce.number().int().nonnegative().default(3),
  EXPIRE_HOLDS_CRON: z.string().min(1).default('*/1 * * * *'),
  AUTO_CHECKOUT_CRON: z.string().min(1).default('*/5 * * * *'),
  REMINDERS_CRON: z.string().min(1).default('*/5 * * * *'),
  RENTAL_PLATFORM_FEE_RATE: z.coerce.number().min(0).max(1).default(0),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return parsed.data;
}
