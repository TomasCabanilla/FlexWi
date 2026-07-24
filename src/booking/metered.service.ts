import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DisputeStatus, OwnerProfile, ProfessionalProfile, SpaceBooking } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { MAX_BOOKING_HORIZON_DAYS, MAX_RENTAL_HOURS } from './rental.constants';
import { AuditService } from '../common/audit/audit.service';
import { round2 } from '../common/money/money.util';
import { retryOnTransient } from '../common/util/retry';
import { isWithinWeeklyAvailability } from '../availability/availability.util';
import { GamificationService } from '../gamification/gamification.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { billedHoursWithinBlock } from './billing.util';
import { ExtendRentalDto, OpenDisputeDto, ResolveDisputeDto } from './dto/metered.dto';
import { SpaceBookingRepository } from './repositories/space-booking.repository';

/**
 * Alquiler medido + anti-abuso (CLAUDE.md §6).
 *  - El PROFESIONAL dispara su propio check-in/check-out (el dueño NO puede inflar el tiempo).
 *  - Si el profesional no marca check-out, un job hace auto-checkout al fin del bloque
 *    (autoCheckedOut=true): no puede pagar de menos "olvidándose".
 *  - Se cobra por actualHours DENTRO del bloque; nunca más allá sin una extensión.
 *  - Discrepancias: disputeStatus=OPEN → revisión de plataforma; default = bloque reservado.
 *  - Todo check-in/out queda en AuditLog con timestamp.
 */
@Injectable()
export class MeteredService {
  private readonly logger = new Logger(MeteredService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: SpaceBookingRepository,
    private readonly audit: AuditService,
    private readonly gamification: GamificationService,
    private readonly payments: PaymentsService,
    private readonly config: ConfigService,
  ) {}

  private get noShowCfg() {
    return this.config.get<{
      penaltyPct: number;
      floorRentalMult: number;
      capRentalMult: number;
      forgiveFirstPer12mo: boolean;
      graceMinutes: number;
    }>('noShow')!;
  }

  /**
   * Captura los pagos de una reserva completada (Paso 5), best-effort: alquiler (pro→dueño) por
   * el monto real usado + el servicio (cliente→pro) de cada turno completado. Si no hubo
   * autorización previa (flujo sin pago), es no-op.
   */
  private async capturePayments(bookingId: string, rentalAmount: string): Promise<void> {
    // Pata ALQUILER (pro→dueño): el dueño cobra el 100% de lo usado.
    try {
      await this.payments.captureRental(bookingId, rentalAmount);
    } catch (e) {
      this.logger.error(`Captura de alquiler de la reserva ${bookingId} falló: ${e}`);
    }
    // Redención de créditos (Fase 2): rebate plataforma→pro. INDEPENDIENTE de la captura de
    // servicios (las dos patas 1:1 son independientes, §6) → una falla de servicio no debe
    // bloquear el rebate del alquiler (FM-8). Self-gated + idempotente; el sweep es el backstop durable.
    await this.payments.subsidizeRentalIfEligible(bookingId).catch((e) =>
      this.logger.error(`Redención de créditos de la reserva ${bookingId} falló: ${e}`),
    );
    // Pata SERVICIO (cliente→pro): cada turno completado, best-effort e independiente.
    try {
      const appts = await this.prisma.appointment.findMany({
        where: { spaceBookingId: bookingId, status: 'COMPLETED' },
        select: { id: true },
      });
      for (const a of appts) {
        await this.payments.captureAppointmentService(a.id);
      }
    } catch (e) {
      this.logger.error(`Captura de servicios de la reserva ${bookingId} falló: ${e}`);
    }
  }

  // --------------------------------------------------- profesional: check-in/out

  async checkIn(userId: string, bookingId: string) {
    const pro = await this.requireProfessional(userId);
    const booking = await this.loadOwnBooking(bookingId, pro.id);
    if (booking.status !== 'CONFIRMED') {
      throw new BadRequestException('Solo se hace check-in de una reserva confirmada');
    }
    if (booking.checkInAt) {
      throw new BadRequestException('Ya hiciste check-in');
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // CAS: solo si sigue CONFIRMED sin check-in (evita doble check-in concurrente).
      const started = await tx.spaceBooking.updateMany({
        where: { id: bookingId, status: 'CONFIRMED', checkInAt: null },
        data: { checkInAt: now, status: 'IN_PROGRESS' },
      });
      if (started.count !== 1) {
        throw new ConflictException('La reserva ya tiene check-in');
      }
      await tx.appointment.updateMany({
        where: { spaceBookingId: bookingId, status: 'CONFIRMED' },
        data: { status: 'IN_PROGRESS' },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'RENTAL_CHECK_IN',
          entityType: 'SpaceBooking',
          entityId: bookingId,
          after: { checkInAt: now.toISOString() },
        },
        tx,
      );
    });
    return this.bookings.findById(bookingId);
  }

  async checkOut(userId: string, bookingId: string) {
    const pro = await this.requireProfessional(userId);
    const booking = await this.loadOwnBooking(bookingId, pro.id);
    if (!booking.checkInAt) {
      throw new BadRequestException('Tenés que hacer check-in primero');
    }
    if (booking.status === 'COMPLETED' || booking.checkOutAt) {
      throw new BadRequestException('La reserva ya fue cerrada');
    }
    const now = new Date();
    const { actualHours, total } = this.computeBilling(booking, booking.checkInAt, now);

    await this.prisma.$transaction(async (tx) => {
      // CAS: cobra UNA sola vez el bloque, gane el check-out manual o el auto-checkout.
      const closed = await tx.spaceBooking.updateMany({
        where: { id: bookingId, status: 'IN_PROGRESS', checkOutAt: null },
        data: {
          checkOutAt: now,
          actualHours: actualHours.toFixed(2),
          totalAmount: total.toFixed(2),
          status: 'COMPLETED',
        },
      });
      if (closed.count !== 1) {
        throw new ConflictException('La reserva ya fue cerrada');
      }
      // Solo se completan los turnos que realmente empezaron (IN_PROGRESS). Un CONFIRMED sin
      // check-in NO es COMPLETED (sería un no-show; lo maneja el sweep de abandonados).
      await tx.appointment.updateMany({
        where: { spaceBookingId: bookingId, status: 'IN_PROGRESS' },
        data: { status: 'COMPLETED' },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'RENTAL_CHECK_OUT',
          entityType: 'SpaceBooking',
          entityId: bookingId,
          after: {
            checkOutAt: now.toISOString(),
            actualHours: actualHours.toFixed(2),
            totalAmount: total.toFixed(2),
          },
        },
        tx,
      );
    });
    // Paso 5: capturar alquiler (pro→dueño) por el tiempo real + servicio (cliente→pro).
    await this.capturePayments(bookingId, total.toFixed(2));
    // Paso 7: acreditar puntos de los turnos recién completados (idempotente, best-effort).
    await this.gamification.awardForBooking(bookingId);
    return this.bookings.findById(bookingId);
  }

  // --------------------------------------------------- no-show del cliente (caso A)

  /**
   * El PROFESIONAL marca que el cliente no se presentó (CLAUDE.md §6, no-show caso A).
   * Reglas (decididas por chat 2026-07-21): gracia de 15 min desde el inicio; anti-fraude = el pro
   * debe haber hecho check-in (atestó presencia); la 1ª falta en 12 meses se PERDONA (libera el
   * hold); a partir de la 2ª se cobra la penalidad = acotar(50% del servicio, entre 2× y 4× el
   * alquiler del bloque), SIN comisión de plataforma. Requiere consentimiento previo del cliente +
   * excepción de fuerza mayor + sign-off legal AR antes de prod (ver memory/flexwi-open-decisions).
   */
  async markClientNoShow(userId: string, appointmentId: string) {
    const pro = await this.requireProfessional(userId);
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        status: true,
        professionalId: true,
        clientId: true,
        totalAmount: true,
        totalDurationMin: true,
        startDatetime: true,
        spaceBookingId: true,
      },
    });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }
    if (appt.professionalId !== pro.id) {
      throw new ForbiddenException('No es tu turno');
    }
    if (appt.status !== 'CONFIRMED' && appt.status !== 'IN_PROGRESS') {
      throw new BadRequestException('El turno no está en estado para marcar no-show');
    }
    const cfg = this.noShowCfg;
    if (Date.now() < appt.startDatetime.getTime() + cfg.graceMinutes * 60_000) {
      throw new BadRequestException(`Esperá ${cfg.graceMinutes} min de gracia desde el inicio`);
    }
    // Anti-fraude: el pro no puede cobrar un no-show si él mismo no fue (no hizo check-in).
    const booking = appt.spaceBookingId
      ? await this.prisma.spaceBooking.findUnique({
          where: { id: appt.spaceBookingId },
          select: { checkInAt: true, pricePerHour: true },
        })
      : null;
    if (!booking?.checkInAt) {
      throw new BadRequestException('Tenés que haber hecho check-in para marcar un no-show');
    }

    // CAS: mover a NO_SHOW solo si sigue vigente.
    const moved = await this.prisma.appointment.updateMany({
      where: { id: appointmentId, status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
      data: { status: 'NO_SHOW' },
    });
    if (moved.count !== 1) {
      throw new ConflictException('El turno ya cambió de estado');
    }

    // Política de perdón: ¿es la 1ª falta del cliente en los últimos 12 meses?
    const since = new Date();
    since.setMonth(since.getMonth() - 12);
    const priorNoShows = await this.prisma.appointment.count({
      where: {
        clientId: appt.clientId,
        status: 'NO_SHOW',
        startDatetime: { gte: since },
        id: { not: appointmentId },
      },
    });
    await this.prisma.clientProfile.update({
      where: { id: appt.clientId },
      data: { noShowCount: { increment: 1 } },
    });

    if (cfg.forgiveFirstPer12mo && priorNoShows === 0) {
      // 1ª falta perdonada: se libera la autorización del servicio (no se cobra).
      await this.payments.voidServiceAuthorization(appointmentId);
      await this.audit.log({
        actorUserId: userId,
        action: 'CLIENT_NO_SHOW_FORGIVEN',
        entityType: 'Appointment',
        entityId: appointmentId,
      });
      return { id: appointmentId, status: 'NO_SHOW', penaltyCharged: false, forgiven: true };
    }

    // Penalidad = acotar(pct × servicio, entre floor× y cap× el alquiler del turno).
    const rentalForAppt = booking.pricePerHour
      ? round2(round2(booking.pricePerHour.toString()).mul(appt.totalDurationMin).div(60))
      : round2(0);
    const target = round2(round2(appt.totalAmount.toString()).mul(cfg.penaltyPct));
    const floor = round2(rentalForAppt.mul(cfg.floorRentalMult));
    const cap = round2(rentalForAppt.mul(cfg.capRentalMult));
    const penalty = Decimal.min(Decimal.max(target, floor), cap);

    // captureNoShowPenalty acota además a lo realmente autorizado (no captura de más).
    const captured = await this.payments.captureNoShowPenalty(appointmentId, penalty.toFixed(2));
    await this.audit.log({
      actorUserId: userId,
      action: 'CLIENT_NO_SHOW_CHARGED',
      entityType: 'Appointment',
      entityId: appointmentId,
      after: { penalty: penalty.toFixed(2), captured: captured !== null },
    });
    return {
      id: appointmentId,
      status: 'NO_SHOW',
      penaltyCharged: captured !== null,
      penaltyAmount: penalty.toFixed(2),
    };
  }

  // --------------------------------------------------- profesional: extensión

  /**
   * Extiende el uso modelando un bloque ADYACENTE [endActual, newEnd] como una reserva nueva
   * (no muta endDatetime del original): así la EXCLUDE protege contra pisar la próxima reserva
   * (23P01→409) y el cobro extra queda separado. El dueño consintió vía Space.autoApprove.
   */
  async extend(userId: string, bookingId: string, dto: ExtendRentalDto) {
    const pro = await this.requireProfessional(userId);
    const booking = await this.loadOwnBooking(bookingId, pro.id);
    if (booking.status !== 'CONFIRMED' && booking.status !== 'IN_PROGRESS') {
      throw new BadRequestException('Solo se extiende una reserva activa');
    }
    const newEnd = new Date(dto.newEndDatetime);
    if (Number.isNaN(newEnd.getTime()) || newEnd <= booking.endDatetime) {
      throw new BadRequestException('La nueva hora de fin debe ser posterior a la actual');
    }
    // El bloque sigue siendo el contrato: la extensión respeta el tope de horas y horizonte.
    const extHours = (newEnd.getTime() - booking.endDatetime.getTime()) / 3_600_000;
    if (extHours > MAX_RENTAL_HOURS) {
      throw new BadRequestException(`La extensión no puede superar ${MAX_RENTAL_HOURS} horas`);
    }
    if (newEnd.getTime() - Date.now() > MAX_BOOKING_HORIZON_DAYS * 86_400_000) {
      throw new BadRequestException('Fecha demasiado lejana');
    }

    const space = await this.prisma.space.findUnique({
      where: { id: booking.spaceId },
      include: { venue: true, availability: true, exceptions: true },
    });
    if (!space || space.status !== 'ACTIVE' || space.venue.status !== 'ACTIVE') {
      throw new NotFoundException('Espacio no disponible');
    }
    if (!isWithinWeeklyAvailability(space, booking.endDatetime, newEnd)) {
      throw new BadRequestException('La extensión cae fuera del horario del espacio');
    }

    const hours = round2((newEnd.getTime() - booking.endDatetime.getTime()) / 3_600_000);
    const pricePerHour = round2(booking.pricePerHour.toString());
    const id = await retryOnTransient(() =>
      this.bookings.createBooking({
        spaceId: space.id,
        professionalId: pro.id,
        start: booking.endDatetime,
        end: newEnd,
        bookedHours: hours.toFixed(2),
        pricePerHour: pricePerHour.toFixed(2),
        totalAmount: pricePerHour.mul(hours).toFixed(2),
        status: 'CONFIRMED',
        holdExpiresAt: null,
      }),
    );
    await this.audit.log({
      actorUserId: userId,
      action: 'RENTAL_EXTENDED',
      entityType: 'SpaceBooking',
      entityId: id,
      after: { extendsBookingId: bookingId, start: booking.endDatetime, end: newEnd },
    });
    return this.bookings.findById(id);
  }

  // --------------------------------------------------- disputas

  /** El DUEÑO del espacio abre una disputa sobre el tiempo facturado. */
  async openDispute(userId: string, bookingId: string, dto: OpenDisputeDto) {
    const owner = await this.requireOwner(userId);
    const booking = await this.prisma.spaceBooking.findUnique({
      where: { id: bookingId },
      include: { space: { include: { venue: { select: { ownerId: true } } } } },
    });
    if (!booking) {
      throw new NotFoundException('Reserva no encontrada');
    }
    if (booking.space.venue.ownerId !== owner.id) {
      throw new ForbiddenException('Esa reserva no es de tu local');
    }
    if (booking.disputeStatus !== DisputeStatus.NONE) {
      throw new BadRequestException('La reserva ya tiene una disputa');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.spaceBooking.update({
        where: { id: bookingId },
        data: { disputeStatus: DisputeStatus.OPEN },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'DISPUTE_OPENED',
          entityType: 'SpaceBooking',
          entityId: bookingId,
          after: { reason: dto.reason },
        },
        tx,
      );
    });
    return { id: bookingId, disputeStatus: DisputeStatus.OPEN };
  }

  /** Admin resuelve la disputa; default sin override = bloque reservado. */
  async resolveDispute(adminUserId: string, bookingId: string, dto: ResolveDisputeDto) {
    const booking = await this.bookings.findById(bookingId);
    if (!booking) {
      throw new NotFoundException('Reserva no encontrada');
    }
    if (booking.disputeStatus !== DisputeStatus.OPEN) {
      throw new BadRequestException('La reserva no tiene una disputa abierta');
    }
    const data: { disputeStatus: DisputeStatus; actualHours?: string; totalAmount?: string } = {
      disputeStatus: dto.resolution,
    };
    if (dto.actualHours !== undefined) {
      const hours = round2(dto.actualHours);
      // Acotado a [0, bookedHours]: ni negativo (cargo invertido) ni más que el bloque.
      const capped = Decimal.max(Decimal.min(hours, round2(booking.bookedHours.toString())), 0);
      const pricePerHour = round2(booking.pricePerHour.toString());
      data.actualHours = capped.toFixed(2);
      data.totalAmount = round2(pricePerHour.mul(capped)).toFixed(2);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.spaceBooking.update({ where: { id: bookingId }, data });
      await this.audit.log(
        {
          actorUserId: adminUserId,
          action: 'DISPUTE_RESOLVED',
          entityType: 'SpaceBooking',
          entityId: bookingId,
          before: { disputeStatus: DisputeStatus.OPEN },
          after: { ...data },
        },
        tx,
      );
    });
    return this.bookings.findById(bookingId);
  }

  // --------------------------------------------------- job: auto-checkout

  /** Auto-checkout al fin del bloque para reservas IN_PROGRESS sin check-out (anti-underpay). */
  async autoCheckoutSweep(): Promise<number> {
    const now = new Date();
    const stale = await this.prisma.spaceBooking.findMany({
      where: { status: 'IN_PROGRESS', checkOutAt: null, endDatetime: { lte: now } },
      take: 200,
    });
    let count = 0;
    for (const booking of stale) {
      const checkIn = booking.checkInAt ?? booking.startDatetime;
      const { actualHours, total } = this.computeBilling(booking, checkIn, booking.endDatetime);
      const applied = await this.prisma.$transaction(async (tx) => {
        // CAS: si un check-out manual ya cerró la reserva, este barrido no hace nada.
        const closed = await tx.spaceBooking.updateMany({
          where: { id: booking.id, status: 'IN_PROGRESS', checkOutAt: null },
          data: {
            checkOutAt: booking.endDatetime,
            autoCheckedOut: true,
            actualHours: actualHours.toFixed(2),
            totalAmount: total.toFixed(2),
            status: 'COMPLETED',
          },
        });
        if (closed.count !== 1) {
          return false;
        }
        await tx.appointment.updateMany({
          where: { spaceBookingId: booking.id, status: 'IN_PROGRESS' },
          data: { status: 'COMPLETED' },
        });
        await this.audit.log(
          {
            actorUserId: null,
            action: 'RENTAL_AUTO_CHECK_OUT',
            entityType: 'SpaceBooking',
            entityId: booking.id,
            after: { actualHours: actualHours.toFixed(2), totalAmount: total.toFixed(2) },
          },
          tx,
        );
        return true;
      });
      if (applied) {
        count += 1;
        // Paso 5: capturar pagos de la reserva cerrada por auto-checkout (best-effort).
        await this.capturePayments(booking.id, total.toFixed(2));
        // Paso 7: acreditar puntos de los turnos cerrados por auto-checkout (best-effort).
        await this.gamification.awardForBooking(booking.id);
      }
    }
    return count;
  }

  /**
   * Barre reservas CONFIRMED abandonadas (nunca se hizo check-in y ya pasó el fin del bloque):
   * libera el slot (que la EXCLUDE mantenía reservado para siempre). Los turnos asociados van a
   * NO_SHOW (no empezó el servicio); el cobro/penalidad por no-show se define en Paso 5/7.
   */
  async sweepAbandonedConfirmed(): Promise<number> {
    const now = new Date();
    const abandoned = await this.prisma.spaceBooking.findMany({
      where: { status: 'CONFIRMED', checkInAt: null, endDatetime: { lte: now } },
      take: 200,
    });
    let count = 0;
    for (const booking of abandoned) {
      const applied = await this.prisma.$transaction(async (tx) => {
        const released = await tx.spaceBooking.updateMany({
          where: { id: booking.id, status: 'CONFIRMED', checkInAt: null },
          data: { status: 'EXPIRED' },
        });
        if (released.count !== 1) {
          return false;
        }
        // Capturar a quiénes afecta ANTES de mover el estado (para el contador de no-shows).
        const affected = await tx.appointment.findMany({
          where: { spaceBookingId: booking.id, status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
          select: { clientId: true },
        });
        await tx.appointment.updateMany({
          where: { spaceBookingId: booking.id, status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
          data: { status: 'NO_SHOW' },
        });
        // Incrementar noShowCount por cliente: alimenta el bloqueo anti-farming de gamificación
        // (CLAUDE.md §6). La CAS de la reserva garantiza que esto corre una sola vez.
        const clientIds = [...new Set(affected.map((a) => a.clientId))];
        for (const clientId of clientIds) {
          await tx.clientProfile.update({
            where: { id: clientId },
            data: { noShowCount: { increment: 1 } },
          });
        }
        await this.audit.log(
          {
            actorUserId: null,
            action: 'RENTAL_ABANDONED_RELEASED',
            entityType: 'SpaceBooking',
            entityId: booking.id,
            after: { noShowClients: clientIds.length },
          },
          tx,
        );
        return true;
      });
      if (applied) {
        count += 1;
        // Paso 5: liberar la autorización del servicio de los turnos NO_SHOW (no se prestó el
        // servicio, no se cobra el bloque) — evita que el hold quede colgado en la tarjeta.
        try {
          const noShowAppts = await this.prisma.appointment.findMany({
            where: { spaceBookingId: booking.id, status: 'NO_SHOW' },
            select: { id: true },
          });
          for (const a of noShowAppts) {
            await this.payments.voidServiceAuthorization(a.id);
          }
        } catch (e) {
          this.logger.error(`Void de autorizaciones de ${booking.id} falló: ${e}`);
        }
      }
    }
    return count;
  }

  // ------------------------------------------------------------- internals

  private computeBilling(
    booking: SpaceBooking,
    checkIn: Date,
    checkOut: Date,
  ): { actualHours: Decimal; total: Decimal } {
    const billed = billedHoursWithinBlock(
      checkIn,
      checkOut,
      booking.startDatetime,
      booking.endDatetime,
    );
    const capped = Decimal.min(round2(billed), round2(booking.bookedHours.toString()));
    const actualHours = round2(capped);
    const total = round2(round2(booking.pricePerHour.toString()).mul(actualHours));
    return { actualHours, total };
  }

  private async requireProfessional(userId: string): Promise<ProfessionalProfile> {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }

  private async requireOwner(userId: string): Promise<OwnerProfile> {
    const owner = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (!owner) {
      throw new ForbiddenException('No tenés perfil de dueño');
    }
    return owner;
  }

  private async loadOwnBooking(bookingId: string, professionalId: string): Promise<SpaceBooking> {
    const booking = await this.bookings.findById(bookingId);
    if (!booking) {
      throw new NotFoundException('Reserva no encontrada');
    }
    if (booking.professionalId !== professionalId) {
      throw new ForbiddenException('Esa reserva no es tuya');
    }
    return booking;
  }
}
