import { Module } from '@nestjs/common';
import { PromotionsController } from './promotions.controller';
import { PromotionsService } from './promotions.service';

/**
 * Promociones pro-funded (servicio) y owner-funded (alquiler). Depende solo de módulos @Global
 * (Prisma), así que PaymentsModule lo importa sin ciclo para resolver/aplicar descuentos en el
 * authorize del servicio y el capture del alquiler.
 */
@Module({
  controllers: [PromotionsController],
  providers: [PromotionsService],
  exports: [PromotionsService],
})
export class PromotionsModule {}
