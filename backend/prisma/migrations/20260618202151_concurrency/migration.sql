-- =====================================================================
-- 0002 — Constraints EXCLUDE anti-double-booking (de 0002_concurrency.sql)
-- =====================================================================
-- Plegado en una migración REAL de Prisma para que `prisma migrate deploy` lo
-- aplique en prod Y en la DB de test (CLAUDE.md §8). Es la ÚNICA defensa robusta
-- contra el double-booking: NO es código (CLAUDE.md §5).
--
-- Patrón de uso en la app: NUNCA "SELECT libre? then INSERT" (race condition).
-- Insertá/confirmá dentro de una transacción por $executeRaw y capturá la
-- violación (Postgres 23P01 → Prisma P2010) para responder 409.
--
-- Idempotente: cada constraint se crea sólo si no existe (DO + pg_constraint),
-- así `migrate deploy`, db:setup y el bootstrap de e2e se pueden re-correr.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1) Un espacio no puede tener dos reservas solapadas (incluye HELD: protege el
--    slot mientras el cliente decide aceptar el local propuesto).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'space_booking_no_overlap') THEN
    ALTER TABLE "SpaceBooking"
      ADD CONSTRAINT space_booking_no_overlap
      EXCLUDE USING gist (
        "spaceId" WITH =,
        tstzrange("startDatetime", "endDatetime", '[)') WITH &&
      )
      WHERE (status IN ('HELD', 'CONFIRMED', 'IN_PROGRESS'));
  END IF;
END $$;

-- 2) Un profesional no puede estar en dos turnos solapados.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointment_professional_no_overlap') THEN
    ALTER TABLE "Appointment"
      ADD CONSTRAINT appointment_professional_no_overlap
      EXCLUDE USING gist (
        "professionalId" WITH =,
        tstzrange("startDatetime", "endDatetime", '[)') WITH &&
      )
      WHERE (status IN ('LOCATION_PROPOSED', 'CONFIRMED', 'IN_PROGRESS'));
  END IF;
END $$;

-- 3) (Recomendado) Un cliente no puede tener dos turnos confirmados solapados.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointment_client_no_overlap') THEN
    ALTER TABLE "Appointment"
      ADD CONSTRAINT appointment_client_no_overlap
      EXCLUDE USING gist (
        "clientId" WITH =,
        tstzrange("startDatetime", "endDatetime", '[)') WITH &&
      )
      WHERE (status IN ('CONFIRMED', 'IN_PROGRESS'));
  END IF;
END $$;

-- Nota DST/timezone: startDatetime/endDatetime son timestamptz (UTC). El cálculo
-- de slots desde la disponibilidad semanal (dayOfWeek + HH:mm) debe convertir con
-- Venue.timezone ANTES de persistir el instante absoluto (CLAUDE.md §5).
