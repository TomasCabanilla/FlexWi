import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ProfessionalProfile, SpaceBooking } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { round2 } from '../common/money/money.util';
import { retryOnTransient } from '../common/util/retry';
import { isWithinWeeklyAvailability } from '../availability/availability.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRentalDto } from './dto/booking.dto';
import { MAX_RENTAL_HOURS } from './rental.constants';
import { SpaceBookingRepository } from './repositories/space-booking.repository';

/**
 * Modo "estacionado/proactivo": el profesional alquila un bloque en un espacio SIN que haya
 * cliente. Se crea un SpaceBooking CONFIRMED al instante (Space.autoApprove). El cobro del
 * alquiler (SPACE_RENTAL, pro → dueño) se cablea en Paso 5; acá queda el hook.
 */
@Injectable()
export class RentalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: SpaceBookingRepository,
    private readonly audit: AuditService,
  ) {}

  async createRental(userId: string, dto: CreateRentalDto): Promise<SpaceBooking | null> {
    const pro = await this.requireProfessional(userId);
    const start = new Date(dto.startDatetime);
    const end = new Date(dto.endDatetime);
    this.assertRange(start, end);

    const space = await this.prisma.space.findUnique({
      where: { id: dto.spaceId },
      include: { venue: true, availability: true, exceptions: true },
    });
    if (!space || space.status !== 'ACTIVE' || space.venue.status !== 'ACTIVE') {
      throw new NotFoundException('Espacio no disponible');
    }
    if (!isWithinWeeklyAvailability(space, start, end)) {
      throw new BadRequestException('El bloque está fuera del horario del espacio');
    }

    const hours = round2((end.getTime() - start.getTime()) / 3_600_000);
    const pricePerHour = round2(space.basePriceHour.toString());
    const totalAmount = round2(pricePerHour.mul(hours));

    const id = await retryOnTransient(() =>
      this.bookings.createBooking({
        spaceId: space.id,
        professionalId: pro.id,
        start,
        end,
        bookedHours: hours.toFixed(2),
        pricePerHour: pricePerHour.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        status: 'CONFIRMED',
        holdExpiresAt: null,
      }),
    );

    await this.audit.log({
      actorUserId: userId,
      action: 'SPACE_RENTAL_CREATED',
      entityType: 'SpaceBooking',
      entityId: id,
      after: { spaceId: space.id, start, end },
    });
    // TODO Paso 5: authorize/capture SPACE_RENTAL (profesional → dueño) vía PaymentProvider.
    return this.bookings.findById(id);
  }

  async listMine(userId: string) {
    const pro = await this.requireProfessional(userId);
    return this.prisma.spaceBooking.findMany({
      where: { professionalId: pro.id },
      orderBy: { startDatetime: 'desc' },
      take: 100,
      include: { space: { select: { name: true, venue: { select: { name: true, address: true } } } } },
    });
  }

  async cancelMine(userId: string, bookingId: string) {
    const pro = await this.requireProfessional(userId);
    const booking = await this.bookings.findById(bookingId);
    if (!booking || booking.professionalId !== pro.id) {
      throw new NotFoundException('Reserva no encontrada');
    }
    if (booking.status === 'IN_PROGRESS' || booking.status === 'COMPLETED') {
      throw new BadRequestException('No se puede cancelar una reserva en curso o completada');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.spaceBooking.update({ where: { id: bookingId }, data: { status: 'CANCELLED' } });
      // No dejar turnos colgando de una reserva muerta (relación 1:N): se cancelan también.
      await tx.appointment.updateMany({
        where: { spaceBookingId: bookingId, status: { in: ['LOCATION_PROPOSED', 'CONFIRMED'] } },
        data: { status: 'CANCELLED', spaceBookingId: null },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'SPACE_RENTAL_CANCELLED',
          entityType: 'SpaceBooking',
          entityId: bookingId,
        },
        tx,
      );
    });
    return { id: bookingId, status: 'CANCELLED' };
  }

  private async requireProfessional(userId: string): Promise<ProfessionalProfile> {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }

  private assertRange(start: Date, end: Date): void {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    if (end.getTime() - start.getTime() > MAX_RENTAL_HOURS * 3_600_000) {
      throw new BadRequestException(`Máximo ${MAX_RENTAL_HOURS} horas por bloque`);
    }
  }
}
