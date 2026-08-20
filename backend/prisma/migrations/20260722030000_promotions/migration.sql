-- CreateEnum
CREATE TYPE "RentalPromoType" AS ENUM ('PCT_OFF', 'FIXED_OFF', 'FIRST_HOUR_FREE', 'FIRST_N_HOURS_FREE');

-- CreateEnum
CREATE TYPE "RentalPromoEligibility" AS ENUM ('ALL_PROS', 'VERIFIED_ONLY', 'MIN_RATING', 'NEW_TO_VENUE');

-- DropIndex
DROP INDEX "AppointmentPromotion_appointmentId_idx";

-- CreateTable
CREATE TABLE "SpaceRentalPromo" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "venueId" TEXT,
    "spaceId" TEXT,
    "title" TEXT NOT NULL,
    "promoType" "RentalPromoType" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "eligibility" "RentalPromoEligibility" NOT NULL DEFAULT 'ALL_PROS',
    "minRating" DECIMAL(3,2),
    "startsAt" TIMESTAMPTZ NOT NULL,
    "endsAt" TIMESTAMPTZ NOT NULL,
    "maxRedemptions" INTEGER,
    "oncePerPro" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpaceRentalPromo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentalPromoRedemption" (
    "id" TEXT NOT NULL,
    "promoId" TEXT NOT NULL,
    "spaceBookingId" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "discountApplied" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentalPromoRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SpaceRentalPromo_ownerId_idx" ON "SpaceRentalPromo"("ownerId");

-- CreateIndex
CREATE INDEX "SpaceRentalPromo_venueId_idx" ON "SpaceRentalPromo"("venueId");

-- CreateIndex
CREATE INDEX "SpaceRentalPromo_spaceId_idx" ON "SpaceRentalPromo"("spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalPromoRedemption_spaceBookingId_key" ON "RentalPromoRedemption"("spaceBookingId");

-- CreateIndex
CREATE INDEX "RentalPromoRedemption_promoId_idx" ON "RentalPromoRedemption"("promoId");

-- CreateIndex
CREATE INDEX "RentalPromoRedemption_professionalId_idx" ON "RentalPromoRedemption"("professionalId");

-- CreateIndex
CREATE INDEX "AppointmentPromotion_promotionId_idx" ON "AppointmentPromotion"("promotionId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentPromotion_appointmentId_key" ON "AppointmentPromotion"("appointmentId");

-- AddForeignKey
ALTER TABLE "SpaceRentalPromo" ADD CONSTRAINT "SpaceRentalPromo_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "OwnerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpaceRentalPromo" ADD CONSTRAINT "SpaceRentalPromo_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpaceRentalPromo" ADD CONSTRAINT "SpaceRentalPromo_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentalPromoRedemption" ADD CONSTRAINT "RentalPromoRedemption_promoId_fkey" FOREIGN KEY ("promoId") REFERENCES "SpaceRentalPromo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentalPromoRedemption" ADD CONSTRAINT "RentalPromoRedemption_spaceBookingId_fkey" FOREIGN KEY ("spaceBookingId") REFERENCES "SpaceBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

