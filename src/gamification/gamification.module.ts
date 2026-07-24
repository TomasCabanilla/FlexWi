import { Module } from '@nestjs/common';
import { GamificationController } from './gamification.controller';
import { GamificationService } from './gamification.service';
import { WheelService } from './wheel.service';

/**
 * Paso 7 — Gamificación. Puntos de fidelidad (ledger PointsTransaction), niveles, canje de
 * recompensas (Reward/RewardRedemption) y ruleta (WheelSpin, detrás de feature flag apagado).
 * Exporta GamificationService para que booking acredite puntos al completar un turno.
 */
@Module({
  controllers: [GamificationController],
  providers: [GamificationService, WheelService],
  exports: [GamificationService],
})
export class GamificationModule {}
