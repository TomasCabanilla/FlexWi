# FlexWi Backend — Handoff completo (para continuar en un chat nuevo)

> Documento de traspaso. Leer ESTO + [`CLAUDE.md`](./CLAUDE.md) (convenciones obligatorias) +
> `prisma/schema.prisma` (modelo de datos) antes de seguir. Última actualización: 2026-07-23.
>
> **El sistema se llama FlexWi** (renombrado desde "TuHora" el 2026-07-23; el cambio es completo en
> código/config/DB/tests/docs/memoria). NOTA: la carpeta del repo puede seguir llamándose
> `backend-tuhora` en el filesystem — renombrala a `backend-flexwi` cuando quieras para que las rutas
> coincidan (es el único resto físico; `.claude/settings.local.json` referencia la ruta real actual).

## 0. Cómo retomar en un chat nuevo de Claude Code

1. Abrí Claude Code **en esta misma carpeta** (`/Users/indalecio/backend-flexwi/backend`).
   La **memoria del proyecto** (`memory/MEMORY.md`, `flexwi-status.md`, `flexwi-open-decisions.md`)
   se carga sola en cada sesión nueva — ya trae el estado y las decisiones pendientes.
2. Pedile que lea: `HANDOFF.md`, `CLAUDE.md`, `prisma/schema.prisma`.
3. Protocolo de trabajo (de `CLAUDE.md` §10 y el master prompt): **módulo por módulo**, al
   terminar cada paso correr tests, mostrar resultado y verificar. Ante decisión de negocio
   ambigua, **preguntar** (no rellenar con suposiciones). Seguridad y concurrencia: no negociables.

## 1. Qué es FlexWi

Marketplace de **tres lados**:
- **Dueños** alquilan capacidad ociosa (sillones/camillas/estaciones) por bloques de tiempo.
- **Profesionales** independientes alquilan esos espacios para atender; tienen perfil público.
- **Clientes** reservan turno con un profesional, eligen horario exacto y pagan anticipado.

Núcleo: triangulación de agendas **sin double-booking**, negociación de lugar, y **dos flujos de
dinero 1:1** (servicio: cliente→profesional con comisión; alquiler: profesional→dueño). La
plataforma NO retiene fondos de terceros (cada parte cobra en su cuenta de Mercado Pago).

## 2. Stack (fijo)

NestJS 10 (TypeScript) · PostgreSQL + Prisma 5.22 · Mercado Pago detrás de un puerto/adaptador
`PaymentProvider` · Push: FCM · Swagger en `/docs` · Jest (unit) + Supertest (e2e) · Deploy: Railway.

## 3. Cómo correr el proyecto

```bash
# Node 22 (el default de nvm puede ser v16 EOL — SIEMPRE usar 22)
nvm use 22                 # o: export PATH="$HOME/.nvm/versions/node/v22.14.0/bin:$PATH"
npm install
docker compose up -d       # Postgres 16 en localhost:5433 (trae btree_gist)
npm run prisma:generate
npm run migrate:dev        # aplica las 13 migraciones (incluye las constraints EXCLUDE)
npm run start:dev          # http://localhost:3000 — Swagger en /docs

# Tests
npm test                   # unit (Prisma mockeado)
npm run test:e2e           # e2e: levanta Postgres efímero con Testcontainers (necesita Docker)
```

Estado actual: **build OK, 95 unit + 112 e2e (18 suites) en verde.** Postgres de dev en :5433
(DB/usuario `flexwi`). Además de Pasos 0–8 + Paso 5 (mocks): **pro-rewards Fase 1 + Fase 2** y
**promociones (pro/dueño)** construidas, testeadas y security-reviewed (ver abajo).
No-show caso A (cliente no viene) IMPLEMENTADO: `POST /appointments/:id/no-show` (ver §7 no-show).
(Nota: los e2e usan fechas relativas a hoy; si un test falla con "horario debe ser futuro" es
porque quedó una fecha hardcodeada vieja — usar `Date.now()+N`.)
`.env` ya tiene valores de dev; los secretos reales van en Railway (nunca en el repo).

## 4. Qué está construido (Pasos 0–8 completos; Paso 5 Payments construido y testeado con mocks, falta cerrar OAuth/webhooks en vivo)

Cada paso se construyó + se le corrió un **review de seguridad adversarial** (varios con Workflow
multi-agente "ultracode") y se aplicaron los fixes. Resumen:

### Paso 0 — Scaffolding
NestJS modular, `ValidationPipe` global `{whitelist, forbidNonWhitelisted, transform}`, helmet,
throttler (con `skipIf` NODE_ENV==='test'), CORS por allowlist, config validada con **zod**
(fail-fast), Swagger `/docs`, healthcheck `/health` (terminus), límite de body 256kb.
**Concurrencia:** la migración `0002_concurrency` crea 3 constraints **EXCLUDE** (btree_gist)
anti-double-booking; está **plegada en una migración Prisma real e idempotente** → se aplica en
prod y en test. El bootstrap (`assertExcludeConstraints`) verifica al arrancar que existan o no levanta.
**Fix aplicado:** el `schema.prisma` original fallaba `prisma validate` (P1012: faltaba la
back-relation `appointmentServices` en `ProfessionalService`) — corregido.

### Paso 1 — Auth & Users (`src/auth`, `src/users`)
Registro/login/refresh/logout, verificación de email, reset de password, roles
(`UserRoleAssignment`) con aprobación de admin + **guards globales** (`JwtAuthGuard` respeta
`@Public`; `RolesGuard` chequea rol APPROVED en DB → efecto inmediato).
**Seguridad (review aplicado):** argon2id; JWT **HS256 pinneado** + iss/aud; secretos ≥32;
**access+refresh rotado** con **detección de reuse + revocación de familia** (`AuthSession.familyId`);
en DB solo el **HMAC** del token (pepper `AUTH_TOKEN_PEPPER`), nunca el valor; **`tokenVersion`**
(reset/suspensión invalidan los access JWT vigentes al instante, chequeado en el strategy);
**lockout** anti-fuerza-bruta por cuenta (`failedLoginCount`/`lockedUntil`); anti-enumeración en
register/login (argon2 señuelo para igualar timing + catch P2002 de DNI); guards anti-escalada de
ADMIN (no self-request, no self-approval); throttling por endpoint; scrub de tokens en logs.

### Paso 2 — Perfiles & Catálogo + KYC (`src/professionals`, `src/venues/owners.*`, `src/users` clientProfile, `src/catalog`)
`ProfessionalProfile` (+ servicios + categorías), `OwnerProfile`, `ClientProfile`, `Category`
(catálogo: admin CRUD + lectura pública). KYC: subida a **storage privado** (S3/R2) por
**presigned POST** (ata Content-Type + tope 10MB), descarga por URL firmada que **fuerza adjunto**
(anti stored-XSS); la DB guarda solo `fileKey`. Autorización a nivel objeto en todo.
**Fixes:** `iconUrl` solo http/https; `getMe` no expone phone/dni; TTL de URL firmada acotado.

### Paso 3 — Venues, Espacios & Disponibilidad (`src/venues`, `src/spaces`, `src/availability`)
Venue CRUD (owner-scoped, se crea **ACTIVE**), Space CRUD, disponibilidad semanal + excepciones.
`AvailabilityService.findAvailableSpaces`: cálculo de espacios libres para un horario, cruzando
disponibilidad semanal **DST-safe vía Luxon + Venue.timezone**, excepciones y reservas existentes.
**Fix:** query acotada (exige `venueId|city`, ventana ≤24h, `take` 200) anti-DoS.

### Paso 4 — Booking: negociación + concurrencia (CRÍTICO) (`src/booking`)
**Dos modos de alquiler** (decisión de diseño consensuada con el usuario):
- **Proactivo / "estacionado"** (`rental.service`): el profesional alquila un bloque SIN cliente
  → `SpaceBooking` CONFIRMED al instante.
- **Negociación de lugar** (`appointment.service`, máquina de estados `REQUESTED →
  LOCATION_PROPOSED → CONFIRMED`, ramas `RENEGOTIATING/EXPIRED/CANCELLED`): el cliente pide turno
  con horario exacto + su ubicación → se rankean venues por **cercanía Haversine al cliente** →
  el pro propone (crea `SpaceBooking` HELD con TTL, o **reusa su bloque estacionado sin alquiler
  nuevo** = fast-path) → el cliente acepta/rechaza con TTL → renegociación con tope de rondas.
- Job `expire-holds`: libera holds/propuestas vencidas (no corre en test).

**Concurrencia (lo crítico):** las inserciones/transiciones de reserva van por **`$queryRaw`**
capturando la violación de la constraint EXCLUDE (**Postgres 23P01 → 409**), nunca "consultar libre
y después insertar". Transiciones de estado con **compare-and-swap** (`updateMany WHERE status=...`).
Retry ante deadlock transitorio (40P01/40001). Test obligatorio de concurrencia HTTP en verde
(N reservas al mismo slot → 1×201, resto 409).

**Cambio de modelo importante:** `SpaceBooking ↔ Appointment` pasó de 1:1 a **1:N** (migración
`spacebooking_appointments_1n`) — un bloque estacionado aloja varios turnos; el alquiler se cobra
por `SpaceBooking`, el servicio por `Appointment`.

### Paso 6 — Alquiler medido + anti-abuso (`src/booking/metered.*`, `billing.util`)
Check-in/out **disparados por el profesional** (el dueño no puede inflar el tiempo). Cobro por
`actualHours` **acotado al bloque** (`billedHoursWithinBlock`). **Auto-checkout** al fin del bloque
si el pro se olvida (anti-underpay, job `auto-checkout`). Extensión = bloque adyacente (respeta la
EXCLUDE, tope 12h). Disputas: el dueño abre, el admin resuelve (default = bloque).
**Review ultracode (5 lentes + adversarial) → 6 fixes aplicados y testeados:** CAS en
check-in/out/auto-checkout (no doble cobro en carrera manual-vs-job); clamp de horas en disputa a
`[0, bloque]`; tope de extensión; no completar turnos CONFIRMED nunca iniciados; cancelar alquiler
cancela turnos vinculados + audit; **sweep de abandonados** (`sweepAbandonedConfirmed`: CONFIRMED
sin check-in y bloque pasado → EXPIRED libera el slot + turno → NO_SHOW; antes quedaba bloqueado
para siempre por la EXCLUDE).

### Paso 7 — Reseñas, Notificaciones & Gamificación (`src/reviews`, `src/notifications`, `src/gamification`)
Construido sin dependencia de MP. **Diseño de gamificación fundamentado
en research multi-agente** (mejores prácticas de fidelización + análisis legal AR) y consensuado
con el usuario (ver §7). Todo número es **PROVISORIO/configurable** (namespace `gamification`/
`notifications` en `configuration.ts`).
- **Notificaciones**: `NotificationsService` (global) = feed in-app (`Notification`) + fan-out push
  FCM **best-effort que NUNCA lanza** (un push/insert que falla no tumba una transición de turno;
  por eso se invoca **post-commit**). `FcmPushProvider` real (init lazy de firebase-admin, no-op si
  faltan credenciales). Endpoints: feed (`/notifications`, unread-count, read, read-all), device
  tokens FCM (registrar/baja/listar, `deviceToken` **único** en DB). Cableado en las transiciones del
  turno (REQUESTED→pro, LOCATION_PROPOSED→cliente, CONFIRMED→ambos + recordatorios, RENEGOTIATING/
  CANCELLED). Recordatorios (`AppointmentReminder`) programados al confirmar + job `reminders` que
  despacha (CAS por fila).
- **Reseñas**: reseña post-turno (solo `COMPLETED`, una por turno = unique, del cliente dueño),
  recálculo atómico de `averageRating`/`totalReviews` **con lock `FOR UPDATE` del profesional**
  (serializa reseñas concurrentes), respuesta del pro (object-level), listado público (solo nombre
  de pila), favoritos idempotentes.
- **Gamificación** (decisiones del usuario: rebate **~4%**, ruleta **detrás de feature flag APAGADO**):
  - **Puntos** = pasivo. 1 pt/ARS100 de servicio, multiplicador por nivel. Se acreditan **solo en
    COMPLETED**, **idempotente** (índice único PARCIAL `PointsTransaction(appointmentId) WHERE
    reason='EARNED_APPOINTMENT'` → P2002 = ya acreditado). Cableado en `metered` (check-out +
    auto-checkout) + job de catch-up. Ledger con `balanceAfter` + job de reconciliación.
  - **Anti-farming**: ticket mínimo (ARS 2000), self-dealing (mismo userId), tope diario/mensual,
    bloqueo por `noShowCount` (que **ahora SÍ se incrementa** al pasar a NO_SHOW, fix del review).
  - **Niveles** BRONZE→PLATINUM por turnos completados (12 meses; 0/3/8/20), recalculados al ganar.
  - **Recompensas**: catálogo admin (`Reward` + nueva columna `value` ARS), canje gasta puntos (CAS
    anti-overspend) → `RewardRedemption` con vencimiento 60d. **El descuento se financia de la
    comisión** (tope `maxGivebackRatio`); el movimiento real de dinero = hook Paso 5.
  - **Ruleta** (`WheelService`, **OFF** por `GAMI_WHEEL_ENABLED=false`): premio garantizado (sin
    "no premio" → no es azar/sorteo), solo puntos (nunca pesos), sin efectivo, CSPRNG, EV<costo,
    kill-switch por jurisdicción. **No encender en prod hasta sign-off de abogado de promociones.**
  - **Clawback** (revierte puntos en refund) + **reporte de pasivo** admin (puntos×(1-breakage)×valor).
- **Security review ultracode (5 lentes + verificación adversarial, 42 agentes) → 22 hallazgos**;
  arreglados los reales + testeados: (1) **noShowCount nunca se incrementaba** → el bloqueo era
  código muerto (CRÍTICO, arreglado en `sweepAbandonedConfirmed`); (2) race de recálculo de rating →
  lock FOR UPDATE; (3) **PII del cliente** (coords + qrCode/confirmationCode) expuesta al pro en
  `getOne`/`listIncomingAsPro` → redacción por rol; (4) validaciones DTO (deviceToken min-length,
  reply no vacío, reward value>0); (5) reasignación de device token → auditada. Descartados con
  justificación: hijack de token = DoS transitorio (el push va al dispositivo dueño, no roba datos);
  colusión multi-cuenta (puntos/reseñas) = requiere fingerprint de pago (Paso 5); "saldo en notif" =
  dato propio; "averageRating string" = Prisma coacciona a Decimal. Tests Paso 7: **80 e2e totales**.

### Paso 8 — Analytics & Admin (`src/analytics`, `src/admin`)
No depende de MP. **Sin migraciones nuevas** (usa los datos que ya existen). Lo monetario es
**estimado** desde booking hasta Paso 5 (los importes capturados reales vivirán en el ledger).
- **Analytics** (agregación EN VIVO; la precomputación por snapshots `OwnerAnalyticsSnapshot`/
  `DemandSnapshot` queda diferida hasta que la escala lo pida — coherente con "no PostGIS hasta
  cuello de botella"):
  - `GET /analytics/owner` (+ `/owner/demand`) — reservas/ingreso de alquiler/horas por venue del
    dueño (object-level: solo sus venues); demanda por franja día×hora (heatmap por `startDatetime`).
  - `GET /analytics/professional` — turnos completados, valor de servicio, comisión y neto
    **estimados** (`commissionRate` del perfil), rating, y **tasa de no-show sobre entregados**
    (COMPLETED+NO_SHOW, no sobre el pipeline).
  - `GET /analytics/admin` — panorama de plataforma: usuarios por estado/rol, GMV de servicio +
    alquiler (ingresos reconocidos por `endDatetime`), colas (KYC/roles/disputas pendientes),
    fidelidad (puntos vivos), reseñas.
- **Admin** (panel transversal; las aprobaciones de rol/KYC, rewards y resolución de disputas ya
  viven en sus módulos):
  - `GET /admin/users` (búsqueda+filtros+paginación), `GET /admin/users/:id` (sin passwordHash ni
    dni; con stats).
  - `POST /admin/users/:id/suspend` — status SUSPENDED + **bump de tokenVersion** (mata access
    tokens vigentes; el refresh queda bloqueado por status). Guards: no auto-suspensión, no
    suspender a otro ADMIN. `POST .../reactivate` → ACTIVE.
  - `GET /admin/audit-log` (búsqueda con filtros+paginación), `GET /admin/disputes` (triage).
- **Security review ultracode (4 lentes + verificación adversarial, 29 agentes) → 8 hallazgos**,
  todos de calidad/correctitud (sin auth bypass). Arreglados los reales: **N+1 en ownerOverview**
  (cap de venues procesados, anti-DoS), **noShowRate** con denominador correcto (solo entregados),
  `review.aggregate` acotado al rango, e ingresos admin unificados a `endDatetime`. Descartados con
  justificación: race refresh+suspensión (benigno/fail-safe, es Paso 1), `CommissionMilestone` (no
  se popula aún — es Paso 5). Tests Paso 8: **18 e2e** (analytics 5 + admin 6 + asserts; total 89 e2e).

### Paso 5 — Payments (Mercado Pago) — construido + testeado con mocks (2026-07-21)
**Decisión clave (validada por doc + spike en vivo):** **API de Pagos clásica (`/v1/payments`)**, NO
la Orders API — porque solo la clásica soporta **captura PARCIAL** (`transaction_amount` < reservado,
imprescindible para alquiler medido + no-show) y ventana de 7 días. **Spike confirmado en sandbox:**
authorize `capture:false` $2000 → captura parcial $1200 OK. Modelo **marketplace/split**: el pago se
crea con el **token OAuth del vendedor** + comisión como `application_fee`; la plataforma no custodia.
- **`MercadoPagoProvider`** (`fetch` crudo, no SDK): authorize/capture(parcial)/refund/getPayment/
  cancelAuthorization/tokenizeCard + OAuth (createSellerLink/exchange/refresh) + `verifyWebhook`
  (HMAC del manifest `id;request-id;ts`, comparación en tiempo constante). `payment_method_id` se
  deriva del token/BIN (NO se hardcodea). 7 tests unitarios.
- **`PaymentsService`**: onboarding OAuth (state firmado HMAC = CSRF), authorize→capture 2 pasos,
  `Transaction` idempotente (`idempotencyKey` único), **doble asiento en `LedgerEntry`**, tokens del
  vendedor **cifrados AES-256-GCM** en reposo, procesamiento de webhooks (sync de estado),
  reconciliación de autorizaciones colgadas, refresh de token. 11 tests unitarios.
- **Endpoints**: `GET /payments/oauth/link` (pro/dueño), `/oauth/callback` (público, gateado por
  state firmado), `/me/seller-account`; webhook `POST /payments/webhooks/mercadopago`
  (verifica firma → dedup insert-first `PaymentWebhookEvent` → procesa).
- **Cableado**: `appointment.confirm` autoriza el servicio ANTES de la tx (si el cliente manda
  `cardToken`), con **anulación si la confirmación falla** (guard: no anula si el turno ya quedó
  CONFIRMED por una request concurrente); `metered.checkOut`/auto-checkout capturan alquiler
  (por tiempo real) + servicio; `sweepAbandonedConfirmed` libera el hold de los NO_SHOW; job
  `auto-checkout` reconcilia autorizaciones colgadas; job `refresh-mp-token` renueva a los ~6m.
- **Security review ultracode (5 lentes + verificación adversarial, 25 agentes) → 11 hallazgos**,
  TODOS arreglados + testeados: (1) **CRÍTICO** — carrera de doble-confirm anulaba la autorización
  compartida del ganador (turno CONFIRMED sin cobro) → guard por estado del turno; (2) holds
  huérfanos en no-show/abandono → void + job de reconciliación; (3) captura parcial no prorrateaba
  la comisión → prorrateo; (4) refund re-entrante → solo desde CAPTURED; (5) sync regresaba
  PARTIALLY_REFUNDED→CAPTURED → guard de precedencia; (6) tasa de comisión redondeada antes de
  multiplicar → `platformCommission`; (7) capturas best-effort perdidas → reconciliación; (8) refund
  por webhook sin asiento en el ledger → se escribe; (9) cancelAuthorization marcaba CANCELLED en
  falso → solo si la pasarela confirma; (10/11) rotación de keyId en cifrado y ventana de frescura
  del ts del webhook → diferidos (ver §9).

### Premios del profesional (estilo Uber) — FASE 1 (`src/pro-rewards`) — 2026-07-22
Feature nueva grande (diseño en `memory/flexwi-pro-rewards.md`). El usuario la pidió estilo Uber:
**4 niveles, sin bajar la comisión, créditos + beneficios crecientes; y que sea SIEMPRE rentable.**
- **Mecánica**: al **capturar** un servicio se acuñan "créditos de alquiler" en ARS =
  `grantRate[tier] × comisión capturada` (BRONZE 0 / SILVER .10 / GOLD .15 / PLATINUM .20, todos
  ≤ `maxGivebackRatio` 0.20). **Rentable por construcción**: la toma neta nunca baja de
  (1−0.20)×comisión = 12% del GMV. Solo pros **elegibles** (isVerified + rating≥4.5 + ≥20 reviews).
- **Idempotencia**: `RentalCreditLedger.sourceTransactionId @unique`. Se escribe fila SIEMPRE (aun
  con 0 créditos) para blindar también el incremento de `lifetimeCommissionGenerated`.
- **Niveles**: `recomputeTier` = turnos COMPLETED en ventana 90d + rating, dual-gated (15/30/50 ×
  4.6/4.8/4.8). `recomputeAllTiers` paginado por cursor (job semanal). Se recomputa inline en cada
  acuñación.
- **Vencimiento**: `expireStaleCredits` (job diario) vence acuñaciones pasadas de `expiresAt` (90d)
  con marcador `expiredAt` + CAS; escribe fila `EXPIRE` + `AuditLog PRO_REWARD_EXPIRED`.
- **Clawback (del security review)**: `clawbackFromServiceRefund` revierte crédito +
  `lifetimeCommissionGenerated` si la comisión se **devuelve** (refund/chargeback), con prorrateo
  parcial y clamp ≥0, marcador `clawedBackAt`. Cableado en `payments.refund()` y en el chargeback de
  `syncPaymentFromGateway` (best-effort, no bloquea el reembolso). Sin esto, quedaban créditos sin
  respaldo → rompía el invariante de rentabilidad.
- **Endpoints**: `GET /pro-rewards/me` (nivel, balance, progreso al próximo nivel) + `/me/ledger`,
  `@Roles(PROFESSIONAL)`, resuelven el pro por el userId del token. Acuñación cableada en
  `captureAppointmentService` (best-effort).
- **Kill-switch**: `REWARD_ENABLED=false` frena acuñación **y** jobs (vencimiento/recompute). Config
  namespace `proRewards` (REWARD_*) en `configuration.ts`.
- **Security review adversarial (Workflow, 4 lentes + verificación, 11 agentes, 7 crudos → 2
  confirmados)**: clawback (arriba) + AuditLog en vencimiento; hardening extra de los nits refutados
  (kill-switch, paginación, logs). Tests: **18 unit + 9 e2e** (rentabilidad/cap, idempotencia,
  elegibilidad, dual-gate de nivel, ventana 90d, vencimiento, clawback total+parcial+clamp).
- **DIFERIDO a Fase 2** (mueve plata): redención real de créditos → pata `RENTAL_SUBSIDY` (reintegro
  al dueño) + cuenta MP de plataforma + `payoutToSeller` en el port; promos del pro/dueño
  (`SpaceRentalPromo`); perks gratis (boost de ranking/badge); clawback de `lifetimeCommission`
  cuando el crédito ya venció (edge de reporting).

### Premios del profesional — FASE 2 (redención) — 2026-07-22
Decidido con el usuario: **redención "silla más barata"** (el crédito baja el costo NETO de alquiler),
**dueño SIEMPRE cobra 100%**, **auto-aplicada** al capturar el alquiler. Detrás de
`REWARD_REDEMPTION_ENABLED` (default **false**) hasta validar el money-out de MP en sandbox — mismo
patrón que Paso 5 (construido+testeado con mocks, live al deploy).
- **Mecánica (Y), elegida por un panel de diseño (3 arquitectos + síntesis + adversarial)**: `captureRental`
  cobra el 100% pro→dueño (pata del dueño INTACTA, igual que hoy); la plataforma le paga al PRO un
  **rebate** vía `payout` plataforma→pro consumiendo sus créditos → "dueño nunca amortiguador" y
  **fail-closed** son triviales (ninguna rama toca la tx del alquiler ni al dueño). Se descartó (X)
  reintegro-al-dueño: MP da UNA sola captura por autorización → irrecuperable si la 2da pata falla.
- **Consumo FIFO** (`ProRewardsService.reserveRentalCredits`): lotes vivos por `remainingAmount`,
  orden `expiresAt` asc, CAS por-lote; balance -= exactamente lo consumido; UNA fila `REDEEM_RENTAL`
  con `sourceTransactionId` (@unique). `restoreRentalCredits` (rollback) crea un lote `REDEEM_REVERSAL`
  vivo. `expireStaleCredits`/`clawback` migrados a operar sobre `remainingAmount` (un lote parcialmente
  redimido vence/clawbackea solo su remanente).
- **Orquestación** (`PaymentsService.subsidizeRentalIfEligible`, self-gated + idempotente por
  `subsidy-${bookingId}`): FASE 1 (tx atómica) crea `RENTAL_SUBSIDY` PENDING + reserva créditos;
  FASE 2 `provider.payout` (idempotencyKey `subsidy-payout-${bookingId}`) → completed→confirm (CAS
  PENDING→CAPTURED + par de asientos, SOLO el ganador escribe), rejected→rollback (restituye),
  processing/throw→queda PENDING. Cableado en `metered.capturePayments` (independiente de la captura
  de servicio, §6).
- **Durabilidad**: jobs `reconcileStaleSubsidies` (re-invoca payout idempotente para cerrar PENDING) +
  `sweepUnsubsidizedRentals` (backstop: alquileres capturados sin subsidio) + **dead-letter** (>3 días
  irrecuperable → restituye créditos, fail-closed). Refund de un alquiler subsidiado: PENDING → resuelve
  el estado real del payout antes de decidir; CAPTURED → flag admin (fuga acotada ≤ maxGiveback).
- **Topes**: `perRedemptionCapPct=0.50` (el pro paga ≥50% del bolsillo). **SIN cap mensual** (sería
  redundante: la rentabilidad ya está garantizada en la ACUÑACIÓN por `maxGivebackRatio`, y varaba
  créditos legítimos de meses previos).
- **Cuenta de plataforma**: un User singleton (`PLATFORM_USER_ID`) con `PaymentSellerAccount` LINKED es
  el pagador del rebate; port nuevo `payout()` (MP money-out, **validar endpoint en sandbox**).
- **Security review adversarial (Workflow, 4 lentes + verificación, 9 agentes) → 4 confirmados, TODOS
  arreglados**: (1) [high] clawback leía `remainingAmount` fuera de la tx (check-then-write) → `SELECT
  … FOR UPDATE`; (2) [high] subsidio PENDING con payout permanentemente impagable quedaba atascado →
  **dead-letter fail-closed**; (3) [medium] clawback parcial estrangulaba el remanente (excluido por
  `clawedBackAt`) → reserve/expiry se rigen por `remainingAmount>0`; (4) [medium] refund con subsidio
  PENDING hacía rollback a ciegas de un payout in-flight → resuelve el estado real primero.
- **DIFERIDO a deploy**: validar money-out MP en sandbox; semillar+fondear la cuenta de plataforma;
  encender el flag; circuit-breaker de fondeo; `sellerTokenOrNull` considerar `expiresAt`.

### Promociones (descuentos NO platform-funded) (`src/promotions`) — 2026-07-23
Dos tipos, ninguno financiado por la plataforma (decisiones del usuario):
- **Promo de SERVICIO del PROFESIONAL (pro-funded)**: el cliente ingresa un `promoCode` al aceptar
  el turno (`RespondProposalDto.promoCode` → `confirm` → `authorizeAppointmentService`). Baja el
  precio del cliente; la **comisión se calcula sobre el precio CON descuento** (decisión del usuario:
  justo + siempre válido) → el pro absorbe el descuento, la plataforma cede su % sobre esa parte.
  **STACKea** con el descuento de fidelidad del cliente (platform-funded, que además baja el fee
  acotado a `maxGivebackRatio`). Usa el modelo `Promotion`/`PromotionService`/`AppointmentPromotion`.
- **Promo de ALQUILER del DUEÑO (owner-funded)**: baja lo que paga el pro por el bloque y lo que
  recibe el dueño (el dueño la absorbe); comisión de alquiler = 0 → 0 costo plataforma. Se aplica al
  **capturar** el alquiler (`captureRental`) sobre el alquiler real. Tipos `PCT_OFF`/`FIXED_OFF`/
  `FIRST_HOUR_FREE`/`FIRST_N_HOURS_FREE`; elegibilidad `ALL_PROS`/`VERIFIED_ONLY`/`MIN_RATING`/
  `NEW_TO_VENUE`; `oncePerPro` + `maxRedemptions`. Modelo `SpaceRentalPromo` + `RentalPromoRedemption`.
- **Aplicación atómica (fix del review)**: `reserveProPromo`/`reserveRentalRedemption` REGISTRAN el
  uso bajo `SELECT … FOR UPDATE` ANTES de aplicar el descuento → los topes (`maxRedemptions`/
  `oncePerPro`) son autoritativos (no check-then-write), idempotentes por turno/bloque; el descuento
  se aplica SOLO si se reservó. La promo del pro se **libera** si la confirmación se anula
  (`releaseServicePromo` en el catch de `confirm` + en el rechazo de la autorización).
- **Endpoints** (`/promotions`): pro CRUD (`POST`/`GET mine`/`PATCH`/`DELETE`) + `GET preview`
  (cliente, sobre SU turno); dueño CRUD (`/rental`) + `GET rental/preview` (pro, sobre SU bloque).
- **Security review adversarial (Workflow, 4 lentes + verificación, 11 agentes) → 7 confirmados,
  TODOS arreglados**: 2 IDOR/BOLA en los preview (faltaba chequeo de propiedad → `@CurrentUser` +
  ownership), 2 check-then-write en topes (→ `FOR UPDATE` atómico), registro best-effort del canje de
  alquiler (→ reserve antes de aplicar), reversión de la reserva en void/reject, y delete de una promo
  con canjes que tiraba 500 (→ 400 + onDelete Restrict para preservar el historial).
- **DIFERIDO**: reversión del canje/uso en un refund de servicio/alquiler ya cobrado (edge de
  contabilidad de topes, no de dinero); prorrateo per-servicio ya está (base = servicios cubiertos).

## 5. Migraciones (orden)

1. `20260618202135_init` — schema base (con el fix P1012).
2. `20260618202151_concurrency` — extensión btree_gist + 3 constraints EXCLUDE (idempotentes).
3. `20260621231301_auth_session_family` — `AuthSession.familyId` (reuse detection).
4. `20260622000509_auth_security_hardening` — `User.tokenVersion/failedLoginCount/lockedUntil`.
5. `20260622052317_spacebooking_appointments_1n` — relación SpaceBooking↔Appointment a 1:N.
6. `20260624000000_device_token_unique` — `DeviceToken.deviceToken` único (upsert idempotente).
7. `20260624010000_gamification` — `Reward.value` (ARS) + índice único PARCIAL anti-doble-acreditación
   de puntos (`PointsTransaction(appointmentId) WHERE reason='EARNED_APPOINTMENT'`, igual que el
   patrón de las EXCLUDE: SQL crudo no expresable en el schema Prisma).
8. `20260721000000_pro_rewards` — premios del profesional: enums `ProfessionalTier` +
   `RentalCreditReason`, columnas en `ProfessionalProfile` (`rewardTier`, `rentalCreditBalance`,
   `tierEvaluatedAt`, `lifetimeCommissionGenerated`) y tabla `RentalCreditLedger` (+ índices + FK).
9. `20260722000000_pro_rewards_expiry` — `RentalCreditLedger.expiredAt` (marcador idempotente del
   job de vencimiento) + índice de barrido.
10. `20260722010000_pro_rewards_clawback` — `RentalCreditLedger.clawedBackAt` (marcador idempotente
    del clawback por refund/chargeback).
11. `20260722020000_pro_rewards_phase2` — redención (Fase 2): enums `RENTAL_SUBSIDY` /
    `REDEEM_REVERSAL` / `RENTAL_SUBSIDY_EXPENSE` / `RENTAL_SUBSIDY_CREDIT`,
    `Transaction.beneficiaryUserId`/`gatewayPayoutId` (+ índices + FK), `RentalCreditLedger.remainingAmount`
    (base del FIFO) **con backfill** (`remainingAmount = creditDelta` de las acuñaciones vivas).
12. `20260722030000_promotions` — promos: `AppointmentPromotion` @unique(appointmentId), enums
    `RentalPromoType`/`RentalPromoEligibility`, modelos `SpaceRentalPromo` + `RentalPromoRedemption`
    (@unique(spaceBookingId)) + índices + FKs.
13. `20260723000000_promo_redemption_restrict` — `RentalPromoRedemption.promo` onDelete Restrict
    (preservar el historial de canjes; borrar una promo con canjes da 400).

## 6. Decisiones de diseño tomadas (no obvias, importantes)

- **Node 22** (el default de nvm es v16 EOL). `.nvmrc` + `engines`.
- **zod** para validar env. **AES-256-GCM a nivel app** (`EncryptionService`) para cifrar tokens
  de MP y de tarjeta en reposo. **Testcontainers** para la DB de test. Storage **S3-compatible**.
- **Venue se crea ACTIVE** (auto-onboarding; el KYC gatea al dueño, no a cada local).
- **Booking: dos modos** (proactivo + negociación) con **fast-path estacionado**; el cliente PUEDE
  pedir un local más cercano, pero **el profesional decide** moverse (carga el costo del alquiler).
- **SpaceBooking↔Appointment 1:N** (un bloque, varios turnos).
- Tests: la suite e2e comparte un Postgres (Testcontainers) con `connection_limit=10`; los bursts
  concurrentes usan `test/utils/resilient.ts` + se asserta la invariante de DB (no el transporte).
  Flakiness residual ~rara = ECONNRESET de supertest (transporte), NO lógica.

## 7. Decisiones de NEGOCIO pendientes (definir por chat — ver `memory/flexwi-open-decisions.md`)

El "Documento de Anteproyecto" (RF/RNF/RN) **no existe**; estos números se definen por chat. Hoy hay
**placeholders PROVISORIOS** en `.env`/`config` marcados como tales:
- **TTLs**: `proResponseDeadline` (30min), `clientResponseDeadline`/`holdExpiresAt` (15min), tope de
  rondas de renegociación (3). Cadencia del sweep < TTL más corto.
- **Gamificación (Paso 7, RESUELTO por chat 2026-06-24, todo configurable PROVISORIO)**: rebate
  **~4%** (1 pt/ARS100 ganar, 1 pt = ARS4 canjear); niveles por turnos completados 12 meses
  (0/3/8/20) con multiplicador 1.0/1.15/1.3/1.5; tope give-back 50% de la comisión; vencimiento 12
  meses inactividad + redención 60d; breakage 25%; **ruleta APAGADA** (`GAMI_WHEEL_ENABLED=false`,
  premio garantizado/solo-puntos/sin-efectivo). **Falta: validar los números reales con el negocio
  y, para encender la ruleta, sign-off de un abogado de promociones/juegos AR (Bases y Condiciones).**
- **Recordatorios** (Paso 7): offsets `REMINDER_OFFSETS_MIN` = 24h y 2h (PROVISORIO).
- **No-show**: monto/fórmula de `NoShowPenalty`, trigger (manual vs auto + grace), splits.
- **Hito de comisión**: umbral (>50?), tasa REDUCED, cuándo aplica. STANDARD ya es 0.15.
- **Estrategia de expiración de autorización de tarjeta** >7 días.
- **Proveedor de email y SMS** (solo FCM/push está fijado).
- **`Space.capacity`**: la EXCLUDE ignora capacity → hoy `capacity>1` es inaplicable. Definir mono-
  vs multi-ocupación (afecta spaces/booking si se cambia).

## 8. Qué falta (próximos pasos)

> **PRÓXIMO INMEDIATO (al 2026-07-23):** ya están HECHOS no-show caso A, descuento de fidelidad del
> cliente, **pro-rewards Fase 1 + Fase 2** (redención "silla más barata", detrás de
> `REWARD_REDEMPTION_ENABLED=false`) y **promociones (pro-funded + owner-funded)** — todos con su
> security review. Lo que queda es transversal: **cerrar Mercado Pago en vivo, que está gateado por el
> DEPLOY**, no por código. MP pide una **URL de sitio pública** para activar las credenciales de
> producción y revelar `MP_CLIENT_ID`/`MP_CLIENT_SECRET`, y el OAuth necesita un `redirect_uri` público
> (`https://<deploy>/payments/oauth/callback`). Al deployar en Railway: (1) cargar `MP_CLIENT_ID`/
> `MP_CLIENT_SECRET`/`MP_WEBHOOK_SECRET`; (2) **validar el money-out de MP en sandbox** + semillar y
> fondear la cuenta de plataforma (`PLATFORM_USER_ID`) para encender la redención Fase 2; (3) recién
> ahí poner `REWARD_REDEMPTION_ENABLED=true`. Ya cargados en `.env` local: `MP_ACCESS_TOKEN` +
> `MP_PUBLIC_KEY` de TEST. Pendientes de negocio menores: hito de comisión (`CommissionMilestone`),
> proveedor de email/SMS.

- **Paso 5 — Payments — construido + testeado con mocks (ver §4).** Spike de captura parcial
  confirmado en vivo. **Para cerrarlo en vivo falta del usuario:** `MP_CLIENT_ID` + `MP_CLIENT_SECRET`
  (OAuth de vendedores → cierra el live-test del `application_fee` sobre captura parcial) y
  `MP_WEBHOOK_SECRET` (firma de webhooks). Ya cargados en `.env` local: `MP_ACCESS_TOKEN` +
  `MP_PUBLIC_KEY` de TEST. Pendiente además: aplicar el descuento de una `RewardRedemption`/premio de
  ruleta al pago (financiado de la comisión, tope `maxGivebackRatio`) + clawback de puntos en refund
  (cablear `gamification.clawbackForAppointment` en el sync de refund del webhook); definir la
  política de penalidad de no-show (hoy el hold se ANULA en no-show; `captureNoShowPenalty` existe
  pero no está cableado a un monto/fórmula — ver §7 no-show). El flujo de tarjeta del cliente
  (cardToken del SDK de MP en el front) es opcional en el accept: si no viene, el turno confirma
  sin cobro (para no romper el flujo hasta tener el front).
- **Paso 7 — Gamificación, Reseñas, Notificaciones — ✅ HECHO** (ver §4). Hooks que dependen de MP y
  quedan como `// TODO Paso 5`: aplicar el descuento de una `RewardRedemption`/premio de ruleta al
  pago de un turno (financiado de la comisión, con tope `maxGivebackRatio`); `clawback` de puntos en
  refund (cablear en el webhook de refund). Email/SMS de notificaciones siguen stub.
- **Paso 8 — Analytics & Admin — ✅ HECHO** (ver §4). Cuando llegue Paso 5: cambiar los importes
  estimados de analytics por los reales del ledger (`LedgerEntry`/`Transaction`).

## 9. Hardening DIFERIDO (no son vulnerabilidades; pendientes para prod)

- **Paso 5 (del security review, diferidos):** (a) `EncryptionService` guarda `keyId` pero lo ignora
  al descifrar → la **rotación de clave** no funciona (con clave única, OK; para rotar, seleccionar
  la clave por `keyId`); (b) el webhook no valida **ventana de frescura del `ts`** (la firma HMAC +
  el dedup de `PaymentWebhookEvent` ya cubren forja y replay; agregar el chequeo de `ts` es
  defensa extra); (c) **multi-refund parcial**: hoy `refund()` solo permite un reembolso por
  transacción (falta un campo `refundedAmount` acumulado en `Transaction` para varios parciales);
  (d) re-enviar el `application_fee` prorrateado a MP en una captura parcial de SERVICIO cuando se
  cablee el no-show (el path vivo hoy es alquiler con fee 0; confirmar el comportamiento del fee de
  MP en el live-test).
- Throttle por-endpoint en endpoints admin de KYC/roles; paginación en listados admin de docs;
  auditar la emisión de URLs de descarga KYC; sniff de magic-bytes post-upload (confirmar que los
  bytes coinciden con el Content-Type declarado).
- Resolver la asimetría documentada: `appointment_professional_no_overlap` incluye
  `LOCATION_PROPOSED` (una propuesta no aceptada bloquea la agenda del pro) y la del cliente no.
- **Paso 8 (del security review, no son vulns):** (a) cap de cantidad de venues por dueño en la
  CREACIÓN (hoy se acota el procesamiento de analytics a 100, que cierra el DoS; el límite de
  producto es decisión de negocio); (b) **race benigno** en `auth.refresh`: si se suspende a un
  usuario en la ventana exacta entre leer su `tokenVersion` y firmar el access token, se emite un
  access token stale que **se rechaza igual** (fail-safe, no es bypass) — opcional: releer
  `tokenVersion` después de `assertUsable`; (c) aplicar `CommissionMilestone` (tasa reducida) al
  estimado de comisión cuando ese flujo se implemente en Paso 5.
- **Paso 7 (del security review, no son vulns):** (a) **device token** — sumar atestación de
  dispositivo (Play Integrity / DeviceCheck) para cerrar el reasignamiento de token (hoy auditado;
  el riesgo real es DoS transitorio, no robo de datos); (b) **anti-colusión** de puntos y de
  inflado de reseñas (cuentas que se reservan entre sí) — requiere fingerprint de pago/dispositivo,
  llega con Paso 5; (c) **reset/decay de `noShowCount`** tras una racha limpia (job); (d) los topes
  diario/mensual de puntos son **soft** (un burst concurrente de completados puede excederlos
  levemente — el índice parcial garantiza 1 acreditación por turno igual); (e) throttle por-endpoint
  en `wheel/spin` y `redeem` cuando se encienda la ruleta; (f) paginación por cursor en
  `gamification/me/history` y `me/redemptions` (hoy `take:100`).

## 10. Mapa rápido de archivos clave

- Concurrencia: `src/booking/repositories/space-booking.repository.ts` (insert raw + 23P01→409),
  `src/common/filters/prisma-exception.filter.ts` (`isExcludeConflict`), `src/common/util/retry.ts`.
- Máquina de estados de turnos: `src/booking/appointment.service.ts`.
- Alquiler proactivo + medido: `src/booking/rental.service.ts`, `src/booking/metered.service.ts`,
  `src/booking/billing.util.ts`.
- Disponibilidad/slots DST-safe: `src/availability/availability.util.ts` + `availability.service.ts`.
- Auth: `src/auth/*` (service, strategies, guards, repositories). Seguridad: `CLAUDE.md` §4.
- Pagos: `src/payments/payments.service.ts` (orquestación + ledger + OAuth + webhooks + reconciliación),
  `adapters/mercadopago/mercadopago.provider.ts` (fetch a `/v1/payments`), `webhooks.controller.ts`
  (firma + dedup + sync), `payments.controller.ts` (OAuth). Cableado en `booking/appointment.service`
  (authorize al confirmar) y `booking/metered.service` (capture al completar).
- Notificaciones: `src/notifications/notifications.service.ts` (feed + push best-effort + reminders),
  `adapters/fcm/fcm-push.provider.ts`. Reseñas: `src/reviews/reviews.service.ts`.
  Gamificación: `src/gamification/gamification.service.ts` (puntos/canje/niveles/jobs),
  `wheel.service.ts` (ruleta off), `gamification.constants.ts` (tabla de premios + niveles).
- Jobs: `src/jobs/*` (expire-holds, auto-checkout [+ reconciliación de pagos], reminders,
  gamification, refresh-mp-token — todos cableados). Ninguno corre en NODE_ENV=test.
- Analytics (agregación en vivo): `src/analytics/analytics.service.ts`. Admin (usuarios/audit/
  disputas): `src/admin/admin.service.ts`.
- Tests: `test/` (e2e con Testcontainers en `test/global-setup.ts`).
