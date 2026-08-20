# FlexWi — Backend

Marketplace de tres lados (dueños de locales · profesionales independientes · clientes).
**NestJS + Prisma + PostgreSQL**, Mercado Pago detrás de una capa de abstracción de pagos.
Convenciones obligatorias en [`CLAUDE.md`](./CLAUDE.md).

## Requisitos

- **Node 20+** (pin: `.nvmrc` → 22). `nvm use`.
- **Docker** (Postgres local + Testcontainers para e2e).

## Puesta en marcha

```bash
nvm use                      # Node 22
npm install
cp .env.example .env         # completar secretos (en prod: Railway)
docker compose up -d         # Postgres en localhost:5433
npm run prisma:generate
npm run migrate:dev          # 0001_init + 0002_concurrency (constraints EXCLUDE)
npm run start:dev            # http://localhost:3000 — Swagger en /docs
```

## Scripts

| Script | Qué hace |
|---|---|
| `start:dev` | Nest en watch |
| `build` / `start` | compila a `dist/` / corre `dist/main.js` |
| `prisma:validate` / `prisma:format` | valida / formatea el schema |
| `migrate:dev` / `migrate:deploy` | migraciones (incluye la de concurrencia) |
| `db:setup` | `migrate deploy` (cubre prod **y** test; aplica las EXCLUDE) |
| `db:seed` | seed de catálogo |
| `test` | unit (Jest, Prisma mockeado) |
| `test:e2e` | e2e (Supertest + Testcontainers Postgres) |
| `test:concurrency` | solo el test de concurrencia de booking |

## Arquitectura (CLAUDE.md §3)

Un módulo Nest por dominio + infraestructura. Controllers finos → services → repositories
(sobre Prisma). Puertos/adaptadores para **pagos**, **storage** y **notificaciones**.

```
src/
  config/         ConfigModule + validación zod (fail-fast)
  common/         filtros (Prisma 23P01→409), decorators, money (redondeo), bootstrap
  prisma/         PrismaService (global)
  crypto/         EncryptionService (AES-256-GCM, cifrado en reposo)
  storage/        StoragePort + adapter S3/R2 (KYC, URLs firmadas)
  payments/       PaymentProvider port + MercadoPagoProvider + webhooks (raw body)
  notifications/  puertos push (FCM) / email / sms
  jobs/           expire-holds · auto-checkout · refresh-mp-token · reminders
  health/         GET /health (Railway probe)
  auth/ users/ professionals/ venues/ spaces/ availability/
  booking/ gamification/ reviews/ analytics/ admin/   (dominio — se construyen por Paso)
test/
  global-setup.ts            Testcontainers Postgres + migrate deploy
  health/ database/ booking/ specs e2e (incl. concurrencia)
```

## Concurrencia (lo crítico, CLAUDE.md §5)

El anti-double-booking es la **constraint EXCLUDE** de la migración `0002_concurrency`
(`btree_gist`), no código. Las inserciones de reservas se hacen por `$executeRaw` dentro de una
transacción y se **captura la violación 23P01 → 409**. Nunca "consultar libre y después insertar".
El bootstrap verifica al arrancar que las 3 constraints existan (si faltan, la app no levanta).

## Estado

**Paso 0 (scaffolding) completo.** Próximo: Paso 1 — Auth & Users (esperando OK).
