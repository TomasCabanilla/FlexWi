import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { ProfessionalsController } from './professionals.controller';
import { ProfessionalsService } from './professionals.service';

/**
 * Paso 2 — Perfiles profesionales, servicios, categorías y KYC (storage privado + URL firmada).
 * KycService viene del StorageModule global. Autorización a nivel objeto (CLAUDE.md §4).
 *
 * Importa BookingModule por `SpaceBookingRepository`: el descubrimiento necesita saber dónde
 * alquiló el profesional para mostrarle al cliente en qué local lo van a atender. La
 * dependencia va en un solo sentido (booking no conoce professionals), así que no hay ciclo.
 */
@Module({
  imports: [BookingModule],
  controllers: [ProfessionalsController],
  providers: [ProfessionalsService],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
