-- AlterTable: Reward gana columna de valor en ARS (DISCOUNT_FIXED / cap de DISCOUNT_PCT / FREE_SERVICE)
ALTER TABLE "Reward" ADD COLUMN     "value" DECIMAL(12,2);

-- Idempotencia de puntos ganados: a lo sumo UNA PointsTransaction EARNED_APPOINTMENT por turno.
-- Índice único PARCIAL (no expresable en Prisma schema): el award captura la violación (P2002)
-- y la trata como "ya acreditado". appointmentId NULL queda fuera del índice (NULLs distintos).
CREATE UNIQUE INDEX "PointsTransaction_appointmentId_earned_key"
  ON "PointsTransaction"("appointmentId")
  WHERE "reason" = 'EARNED_APPOINTMENT';
