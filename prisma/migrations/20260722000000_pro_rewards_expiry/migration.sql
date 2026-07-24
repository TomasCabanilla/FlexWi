-- AlterTable
ALTER TABLE "RentalCreditLedger" ADD COLUMN     "expiredAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "RentalCreditLedger_reason_expiredAt_expiresAt_idx" ON "RentalCreditLedger"("reason", "expiredAt", "expiresAt");
