import { Module } from '@nestjs/common';
import { OwnersController } from './owners.controller';
import { OwnersService } from './owners.service';
import { VenuesController } from './venues.controller';
import { VenuesService } from './venues.service';

/**
 * Paso 2/3 — Dominio del dueño: OwnerProfile + KYC (Paso 2) y Venue + Space + disponibilidad
 * (Paso 3). VenuesService se exporta para que el módulo `spaces` use los endpoints de espacio.
 */
@Module({
  controllers: [OwnersController, VenuesController],
  providers: [OwnersService, VenuesService],
  exports: [OwnersService, VenuesService],
})
export class VenuesModule {}
