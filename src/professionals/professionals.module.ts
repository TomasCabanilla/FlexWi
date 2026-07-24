import { Module } from '@nestjs/common';
import { ProfessionalsController } from './professionals.controller';
import { ProfessionalsService } from './professionals.service';

/**
 * Paso 2 — Perfiles profesionales, servicios, categorías y KYC (storage privado + URL firmada).
 * KycService viene del StorageModule global. Autorización a nivel objeto (CLAUDE.md §4).
 */
@Module({
  controllers: [ProfessionalsController],
  providers: [ProfessionalsService],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
