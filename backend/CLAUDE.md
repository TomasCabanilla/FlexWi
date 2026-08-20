# CLAUDE.md — Convenciones del Backend

Este archivo define CÓMO se construye el backend. Es de cumplimiento obligatorio.
Si algo acá entra en conflicto con un pedido puntual, frená y preguntá antes de desviarte.

## 1. Qué es el sistema

Marketplace de tres lados:
- **Dueños** alquilan capacidad ociosa (sillones/camillas/estaciones) por bloques de tiempo.
- **Profesionales** independientes alquilan esos espacios para atender y tienen perfil público.
- **Clientes** reservan turno con un profesional, eligen horario exacto y pagan anticipado.

Núcleo: triangulación de agendas sin double-booking, negociación de lugar, y dos flujos de
dinero 1:1 (servicio: cliente→profesional; alquiler: profesional→dueño).

## 2. Stack (fijo, no cambiar)

- **NestJS** (TypeScript) — arquitectura modular.
- **PostgreSQL** + **Prisma** (schema en `schema.prisma`). Migración de concurrencia en `0002_concurrency.sql`.
- **Pagos: Mercado Pago PRIMARIA, detrás de una capa de abstracción** (puerto/adaptador).
- **Push: Firebase Cloud Messaging.**
- **Docs/test de endpoints: `@nestjs/swagger`** (Swagger UI en `/docs`) — equivalente a FastAPI.
- **Tests: Jest (unit) + Supertest (e2e).**
- Deploy: Railway.

## 3. Arquitectura

- Un módulo Nest por dominio: `auth`, `users`, `professionals`, `venues`, `spaces`,
  `availability`, `booking` (negociación + turnos), `payments`, `gamification`, `reviews`,
  `notifications`, `analytics`, `admin`.
- **Controllers finos**: validan y delegan. La lógica vive en services. El acceso a datos
  en repositories que envuelven a Prisma.
- **Capa de pagos = puerto/adaptador.** Definí una interfaz `PaymentProvider` con métodos
  como `authorize()`, `capture()`, `refund()`, `tokenizeCard()`, `createSellerLink()`,
  `verifyWebhook()`. Implementá `MercadoPagoProvider`. El resto del sistema NO importa MP
  directamente: solo depende de la interfaz. Esto permite sumar `MobbexProvider` después
  sin reescribir nada. El campo `provider` en `Transaction`/`SavedPaymentMethod`/
  `PaymentSellerAccount` indica qué adaptador usar.

## 4. Seguridad (no negociable)

- **Validación**: `class-validator` + `class-transformer`. `ValidationPipe` global con
  `{ whitelist: true, forbidNonWhitelisted: true, transform: true }`. Todo input entra por DTO.
- **Contraseñas**: `argon2id`. Nunca texto plano, nunca bcrypt sin hash.
- **JWT**: access corto + refresh con **rotación**. En DB se guarda **solo el hash** del
  refresh token (`AuthSession.refreshTokenHash`), nunca el valor. Igual para los tokens de
  reset/verificación (ya son `tokenHash` en el schema).
- **Autorización a nivel objeto**: usá guards + CASL (`@casl/ability`) o checks de propiedad.
  Un profesional NO puede leer el ledger/turnos de otro; un dueño solo ve sus venues; etc.
- **Rate limiting**: `@nestjs/throttler`. **Helmet**. **CORS** estricto (lista blanca de orígenes).
- **Secretos**: `@nestjs/config` con validación (zod/joi). Variables en Railway. Nada en el repo.
- **Datos sensibles cifrados en reposo**: `PaymentSellerAccount.accessToken/refreshToken` y
  `SavedPaymentMethod.gatewayCardToken` se cifran (pgcrypto o cifrado a nivel app).
- **Documentos KYC**: van a **storage privado** (S3/Cloudflare R2) cifrado, con **URLs firmadas**
  de corta duración. La DB guarda solo la `fileKey`, NUNCA una URL pública.
- **Tarjetas**: nunca se guarda el PAN. Solo tokens de la pasarela (PCI: la tarjeta la captura
  el SDK/checkout de la pasarela, no tu backend).
- **Webhooks de pago**: verificar firma SIEMPRE y deduplicar con `PaymentWebhookEvent`
  (`@@unique([provider, eventId])`). Nunca procesar dos veces el mismo evento.
- **Idempotencia**: endpoints de pago usan `idempotencyKey` (único en `Transaction`).
- **Auditoría**: toda acción sensible (cambios de estado de turno, check-in/out, pagos,
  aprobaciones de rol/KYC) escribe en `AuditLog` con `beforeState`/`afterState`.

## 5. Concurrencia (lo más fácil de romper)

- **El anti-double-booking es la constraint EXCLUDE de `0002_concurrency.sql`, NO código.**
- **PROHIBIDO** el patrón "consulto si está libre y después inserto" (tiene race condition).
  En su lugar: dentro de una transacción, insertá/confirmá la reserva y **capturá el error de
  violación de la constraint EXCLUDE** (Postgres `23P01` → Prisma lanza error) para devolver
  `409 Conflict: horario ya tomado`.
- **Hold con TTL**: cuando el profesional propone un local, se crea un `SpaceBooking` en estado
  `HELD` con `holdExpiresAt`. La constraint incluye `HELD`, así que nadie más toma ese slot.
  Un **job programado** libera los `HELD`/propuestas vencidas (status→`EXPIRED`).
- Fechas en rangos: `@db.Timestamptz` (UTC). Convertí desde la disponibilidad semanal usando
  `Venue.timezone` (cuidado con DST) antes de persistir instantes absolutos.

## 6. Dinero (reglas exactas)

- **Dos flujos 1:1 independientes. La plataforma NO retiene fondos de terceros.**
  - `SERVICE_PAYMENT`: el cliente paga, el **profesional es el vendedor**, vos cobrás comisión
    como `application_fee` (split 1:1). El profesional cobra en su propia cuenta de MP.
  - `SPACE_RENTAL`: el profesional paga, el **dueño es el vendedor** (split 1:1). El alquiler es
    independiente de si hubo cliente.
- **Comisión** = take rate porcentual sobre el servicio completado (`ProfessionalProfile.commissionRate`),
  aplicada como `application_fee`. Se reduce por hitos (`CommissionMilestone`, >50 turnos/mes).
  Comisión de plataforma sobre el alquiler = **0% en el MVP** (configurable).
- **Pago en dos pasos**: `authorize` al confirmar el turno → `capture` al completar.
  - Cuidado: las autorizaciones de tarjeta vencen (~7 días). Para reservas a >7 días, autorizá
    24–48 h antes usando la tarjeta tokenizada, o cobrá el bloque al reservar.
- **Alquiler medido (anti-abuso, ambos lados protegidos)**:
  - El bloque reservado (`SpaceBooking.startDatetime/endDatetime`) es el contrato. **Nunca** se
    cobra más allá del bloque sin una extensión que ambos acepten.
  - El **profesional** dispara su propio `checkOut` (el dueño NO puede inflarlo).
  - Si el profesional no marca check-out, **auto-checkout al fin del bloque** (`autoCheckedOut=true`):
    no puede pagar de menos "olvidándose".
  - Se cobra por `actualHours` dentro del bloque; check-in/out quedan en `AuditLog` con timestamp.
  - Discrepancias: `disputeStatus=OPEN` → revisión de plataforma; default = bloque reservado.
- **No-show**: si el cliente no asiste, se captura la `NoShowPenalty` (ya había autorización) y
  el resto se anula; `Appointment.status=NO_SHOW`.

## 7. Flujo de reserva con negociación de lugar (máquina de estados)

`Appointment.status`: `REQUESTED → LOCATION_PROPOSED → CONFIRMED → IN_PROGRESS → COMPLETED`
(con ramas `RENEGOTIATING`, `NO_SHOW`, `CANCELLED`, `EXPIRED`).

1. `REQUESTED`: el cliente elige profesional + servicios + **horario exacto** + su ubicación de
   referencia (`clientRefLatitude/Longitude`). Se setea `proResponseDeadline`. Notificar al profesional.
2. `LOCATION_PROPOSED`: se listan los locales con espacio disponible en ese horario —
   **TODOS los venues activos con disponibilidad, no solo los afiliados** — **ordenados por
   distancia AL CLIENTE ascendente** (Haversine); los más cercanos van como recomendados. El
   profesional elige uno → se crea `SpaceBooking` en `HELD` con `holdExpiresAt` y un
   `AppointmentProposal` con `expiresAt` (`clientResponseDeadline`). Notificar al cliente con
   local + distancia.
3. El cliente **acepta** → autorizar pago del servicio (tarjeta del cliente) + autorizar alquiler
   (tarjeta del profesional), `SpaceBooking`→`CONFIRMED`, `Appointment`→`CONFIRMED`.
   El cliente **rechaza** o vence el TTL → liberar `HELD`, `Appointment`→`RENEGOTIATING`
   (el profesional re-propone) o `CANCELLED` tras el límite de rondas (`renegotiationCount`).
4. Día del servicio: `checkIn` → `checkOut` → capturar servicio (con comisión) + capturar
   alquiler por tiempo real → `COMPLETED`.

**Velocidad**: los espacios disponibles se reservan al instante (`Space.autoApprove=true` por
defecto). No metas aprobación manual del dueño en el camino crítico; a lo sumo el dueño limita
*quién* puede reservar (solo profesionales verificados).

## 8. Testing (por módulo, obligatorio)

- Cada módulo entrega: tests unitarios de services + tests e2e con Supertest de sus endpoints.
- **Test de concurrencia obligatorio** en `booking`: disparar N confirmaciones simultáneas sobre
  el mismo slot y verificar que solo una entra y el resto recibe 409.
- Pagos: integrar y probar contra **sandbox de Mercado Pago** (no plata real).
- DB de test aislada (Testcontainers o Postgres dedicado). La constraint EXCLUDE debe estar
  aplicada en la DB de test.

## 9. Fuera de alcance del MVP (NO construir)

- Suscripciones B2C (`SubscriptionPlan`/`ClientSubscription`).
- Wallet de custodia / payouts propios / retiro anticipado gateado por nivel (la plata la
  retiene cada cuenta de MP, no la plataforma).
- Aprobación manual del dueño por cada reserva.
- PostGIS: el ranking por cercanía usa Haversine en el MVP (el conjunto candidato es chico).
  Migrar a PostGIS solo si la búsqueda geográfica a escala se vuelve cuello de botella.

## 10. Cómo trabajar

- **Módulo por módulo**, en orden de dependencia (ver master_prompt). No generes todo de una.
- Al terminar un módulo: corré sus tests, mostrá el resultado, y esperá revisión antes de seguir.
- Ante una decisión de negocio ambigua, **preguntá**; no rellenes con suposiciones.
