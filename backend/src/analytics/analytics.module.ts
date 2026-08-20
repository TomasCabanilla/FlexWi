import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

/**
 * Paso 8 — Analytics. Dashboards de dueño / profesional / plataforma (admin), agregados EN VIVO
 * desde turnos y reservas. Los importes son estimados hasta Paso 5 (ledger). La precomputación
 * por snapshots (OwnerAnalyticsSnapshot/DemandSnapshot) queda diferida hasta que la escala lo pida.
 */
@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
