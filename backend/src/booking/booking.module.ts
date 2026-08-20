import { Module } from '@nestjs/common';
import { GamificationModule } from '../gamification/gamification.module';
import { PaymentsModule } from '../payments/payments.module';
import { AppointmentController } from './appointment.controller';
import { AppointmentService } from './appointment.service';
import { MeteredController } from './metered.controller';
import { MeteredService } from './metered.service';
import { RentalController } from './rental.controller';
import { RentalService } from './rental.service';
import { SpaceBookingRepository } from './repositories/space-booking.repository';

/**
 * Paso 4 (CRÍTICO) — Booking. Alquiler proactivo + negociación de lugar + concurrencia.
 * Paso 6 — Alquiler medido (check-in/out, auto-checkout, disputas).
 * Inserciones/transiciones de reserva por SQL crudo capturando la violación EXCLUDE (23P01)→409.
 */
@Module({
  imports: [GamificationModule, PaymentsModule],
  controllers: [RentalController, AppointmentController, MeteredController],
  providers: [RentalService, AppointmentService, MeteredService, SpaceBookingRepository],
  exports: [SpaceBookingRepository, AppointmentService, MeteredService],
})
export class BookingModule {}
