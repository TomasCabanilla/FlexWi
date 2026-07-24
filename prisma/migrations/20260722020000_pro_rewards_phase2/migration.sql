-- AlterEnum (solo AGREGA valores; no se usan en este mismo migration)
ALTER TYPE "LedgerEntryType" ADD VALUE 'RENTAL_SUBSIDY_EXPENSE';
ALTER TYPE "LedgerEntryType" ADD VALUE 'RENTAL_SUBSIDY_CREDIT';

-- AlterEnum
ALTER TYPE "RentalCreditReason" ADD VALUE 'REDEEM_REVERSAL';

-- AlterEnum
ALTER TYPE "TransactionType" ADD VALUE 'RENTAL_SUBSIDY';

-- AlterTable
ALTER TABLE "RentalCreditLedger" ADD COLUMN     "remainingAmount" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "beneficiaryUserId" TEXT,
ADD COLUMN     "gatewayPayoutId" TEXT;

-- CreateIndex
CREATE INDEX "RentalCreditLedger_professionalId_reason_expiresAt_idx" ON "RentalCreditLedger"("professionalId", "reason", "expiresAt");

-- CreateIndex
CREATE INDEX "Transaction_beneficiaryUserId_idx" ON "Transaction"("beneficiaryUserId");

-- CreateIndex
CREATE INDEX "Transaction_type_spaceBookingId_idx" ON "Transaction"("type", "spaceBookingId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_beneficiaryUserId_fkey" FOREIGN KEY ("beneficiaryUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill del FIFO: el saldo VIVO de cada acuñación (no vencida, no clawed) = su creditDelta;
-- 0 para acuñaciones ya consumidas/vencidas/clawed. Las filas no-ACCRUAL no participan (quedan NULL).
UPDATE "RentalCreditLedger"
SET "remainingAmount" = "creditDelta"
WHERE "reason" = 'ACCRUAL_COMMISSION'
  AND "expiredAt" IS NULL
  AND "clawedBackAt" IS NULL
  AND "creditDelta" > 0;

UPDATE "RentalCreditLedger"
SET "remainingAmount" = 0
WHERE "reason" = 'ACCRUAL_COMMISSION'
  AND ("expiredAt" IS NOT NULL OR "clawedBackAt" IS NOT NULL OR "creditDelta" <= 0);
