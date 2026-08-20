import { Module } from '@nestjs/common';
import { ProRewardsController } from './pro-rewards.controller';
import { ProRewardsService } from './pro-rewards.service';

/**
 * Premios del profesional (estilo Uber) — Fase 1. Depende solo de módulos @Global
 * (Prisma/Config/Audit), así que PaymentsModule lo importa sin ciclo para acuñar créditos
 * al capturar un servicio. Ver memory/flexwi-pro-rewards.md.
 */
@Module({
  controllers: [ProRewardsController],
  providers: [ProRewardsService],
  exports: [ProRewardsService],
})
export class ProRewardsModule {}
