-- DropForeignKey
ALTER TABLE "RentalPromoRedemption" DROP CONSTRAINT "RentalPromoRedemption_promoId_fkey";

-- AddForeignKey
ALTER TABLE "RentalPromoRedemption" ADD CONSTRAINT "RentalPromoRedemption_promoId_fkey" FOREIGN KEY ("promoId") REFERENCES "SpaceRentalPromo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

