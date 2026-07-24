-- CreateEnum
CREATE TYPE "ProfessionalTier" AS ENUM ('BRONZE', 'SILVER', 'GOLD', 'PLATINUM');

-- CreateEnum
CREATE TYPE "RentalCreditReason" AS ENUM ('ACCRUAL_COMMISSION', 'REDEEM_RENTAL', 'EXPIRE', 'CLAWBACK', 'ADJUSTMENT');

-- AlterTable
ALTER TABLE "ProfessionalProfile" ADD COLUMN     "lifetimeCommissionGenerated" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "rentalCreditBalance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "rewardTier" "ProfessionalTier" NOT NULL DEFAULT 'BRONZE',
ADD COLUMN     "tierEvaluatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "RentalCreditLedger" (
    "id" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "creditDelta" DECIMAL(12,2) NOT NULL,
    "reason" "RentalCreditReason" NOT NULL,
    "commissionBasis" DECIMAL(12,2),
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "sourceTransactionId" TEXT,
    "spaceBookingId" TEXT,
    "monthYear" TEXT,
    "expiresAt" TIMESTAMP(3),
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentalCreditLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RentalCreditLedger_sourceTransactionId_key" ON "RentalCreditLedger"("sourceTransactionId");

-- CreateIndex
CREATE INDEX "RentalCreditLedger_professionalId_idx" ON "RentalCreditLedger"("professionalId");

-- CreateIndex
CREATE INDEX "RentalCreditLedger_professionalId_expiresAt_idx" ON "RentalCreditLedger"("professionalId", "expiresAt");

-- AddForeignKey
ALTER TABLE "RentalCreditLedger" ADD CONSTRAINT "RentalCreditLedger_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "ProfessionalProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

