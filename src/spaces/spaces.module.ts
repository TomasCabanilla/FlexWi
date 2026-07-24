import { Module } from '@nestjs/common';
import { VenuesModule } from '../venues/venues.module';
import { SpacesController } from './spaces.controller';

/** Paso 3 — Endpoints de espacio (update + disponibilidad). Usa VenuesService. */
@Module({
  imports: [VenuesModule],
  controllers: [SpacesController],
})
export class SpacesModule {}
