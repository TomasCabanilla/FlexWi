import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppointmentService } from '../booking/appointment.service';
import { SpaceBookingRepository } from '../booking/repositories/space-booking.repository';

/**
 * Libera holds y propuestas vencidas (CLAUDE.md §5). Corre con cadencia < al TTL más corto.
 *   - sweepExpiredDeadlines: REQUESTED vencido → EXPIRED; LOCATION_PROPOSED vencido → libera
 *     HELD + RENEGOTIATING/CANCELLED; RENEGOTIATING vencido → CANCELLED.
 *   - expireStaleHolds: red de seguridad para HELD huérfanos (UPDATE condicional, no SELECT+UPDATE).
 */
@Injectable()
export class ExpireHoldsJob {
  private readonly logger = new Logger(ExpireHoldsJob.name);

  constructor(
    private readonly appointments: AppointmentService,
    private readonly bookings: SpaceBookingRepository,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    // En tests no corremos el scheduler (evita mutar estado y sumar carga durante los e2e;
    // el barrido se prueba llamando al service directamente).
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const { expiredRequests, renegotiated, abandonedRenegotiations } =
      await this.appointments.sweepExpiredDeadlines();
    const orphanHolds = await this.bookings.expireStaleHolds();
    if (expiredRequests || renegotiated || abandonedRenegotiations || orphanHolds) {
      this.logger.debug(
        `expire: ${expiredRequests} REQUESTED, ${renegotiated} propuestas, ` +
          `${abandonedRenegotiations} renegociaciones abandonadas, ${orphanHolds} holds`,
      );
    }
  }
}
