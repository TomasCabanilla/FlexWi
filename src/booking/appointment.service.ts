import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Appointment,
  ClientProfile,
  ProfessionalProfile,
  SpaceBookingStatus,
} from '@prisma/client';
import { DateTime } from 'luxon';
import { randomBytes, randomUUID } from 'node:crypto';
import { AuditService } from '../common/audit/audit.service';
import { isExcludeConflict } from '../common/filters/prisma-exception.filter';
import { round2 } from '../common/money/money.util';
import { haversineKm } from '../common/util/haversine';
import { retryOnTransient } from '../common/util/retry';
import { isWithinWeeklyAvailability } from '../availability/availability.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProposeLocationDto, RequestAppointmentDto, RespondProposalDto } from './dto/booking.dto';
import { SpaceBookingRepository } from './repositories/space-booking.repository';

const ACTIVE_SPACE_STATUSES: SpaceBookingStatus[] = [
  SpaceBookingStatus.HELD,
  SpaceBookingStatus.CONFIRMED,
  SpaceBookingStatus.IN_PROGRESS,
];

const MAX_PENDING_PER_CLIENT = 15;

const BUSINESS_TZ = 'America/Argentina/Buenos_Aires';
/** Ventana por defecto cuando el profesional todavía no cargó su horario (08:00–22:00). */
const DEFAULT_OPEN_MIN = 8 * 60;
const DEFAULT_CLOSE_MIN = 22 * 60;

/**
 * Fecha legible para notificaciones: "vie 15 de ago, 14:30".
 * Antes se mandaba `toISOString()` crudo y al usuario le llegaba
 * "turno para el 2026-08-10T03:02:00.000Z", que no se entiende.
 */
function formatWhen(date: Date): string {
  return DateTime.fromJSDate(date)
    .setZone(BUSINESS_TZ)
    .setLocale('es-AR')
    .toFormat("ccc d 'de' LLL, HH:mm");
}

/**
 * Máquina de estados del turno con negociación de lugar (CLAUDE.md §7).
 * REQUESTED → LOCATION_PROPOSED → CONFIRMED → IN_PROGRESS → COMPLETED,
 * con ramas RENEGOTIATING / EXPIRED / CANCELLED. Las transiciones que tocan las constraints
 * EXCLUDE (LOCATION_PROPOSED y CONFIRMED) capturan 23P01 → 409.
 */
@Injectable()
export class AppointmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: SpaceBookingRepository,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly payments: PaymentsService,
  ) {}

  private get proResponseTtlMin(): number {
    return this.config.get<number>('booking.proResponseTtlMin') ?? 30;
  }
  private get holdTtlMin(): number {
    return this.config.get<number>('booking.holdTtlMinutes') ?? 15;
  }
  private get maxRounds(): number {
    return this.config.get<number>('booking.maxRenegotiationRounds') ?? 3;
  }

  // ----------------------------------------------------- cliente: pedir turno

  async requestAppointment(userId: string, dto: RequestAppointmentDto) {
    const client = await this.requireClient(userId);
    const start = new Date(dto.startDatetime);
    if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) {
      throw new BadRequestException('El horario debe ser futuro');
    }

    // Tope de turnos pendientes por cliente (anti-abuso: no acumular REQUESTED sin límite).
    const pending = await this.prisma.appointment.count({
      where: {
        clientId: client.id,
        status: { in: ['REQUESTED', 'LOCATION_PROPOSED', 'RENEGOTIATING'] },
      },
    });
    if (pending >= MAX_PENDING_PER_CLIENT) {
      throw new BadRequestException('Tenés demasiados turnos pendientes');
    }

    const professional = await this.prisma.professionalProfile.findUnique({
      where: { id: dto.professionalId },
    });
    if (!professional) {
      throw new NotFoundException('Profesional no encontrado');
    }

    const services = await this.prisma.professionalService.findMany({
      where: { id: { in: dto.serviceIds }, professionalId: professional.id, isActive: true },
    });
    if (services.length !== dto.serviceIds.length) {
      throw new BadRequestException('Servicios inválidos para este profesional');
    }

    const totalDurationMin = services.reduce((acc, s) => acc + s.durationMin, 0);
    const totalAmount = services.reduce((acc, s) => acc.add(s.price.toString()), round2(0));
    const end = new Date(start.getTime() + totalDurationMin * 60_000);

    // El turno tiene que entrar en el horario de atención del profesional. Sin este chequeo
    // se podían pedir turnos de madrugada: el único filtro era "que sea futuro".
    await this.assertWithinWorkingHours(professional.id, start, end);

    // El profesional no puede tener dos turnos encimados. La constraint EXCLUDE recién
    // protege desde LOCATION_PROPOSED, así que a nivel REQUESTED lo validamos acá para no
    // aceptar una solicitud que después sería imposible de confirmar.
    const busy = await this.prisma.appointment.findFirst({
      where: {
        professionalId: professional.id,
        status: { in: ['REQUESTED', 'LOCATION_PROPOSED', 'CONFIRMED', 'IN_PROGRESS'] },
        startDatetime: { lt: end },
        endDatetime: { gt: start },
      },
      select: { id: true },
    });
    if (busy) {
      throw new ConflictException('Ese horario ya está tomado. Elegí otro.');
    }

    const appointment = await this.prisma.appointment.create({
      data: {
        clientId: client.id,
        professionalId: professional.id,
        startDatetime: start,
        endDatetime: end,
        totalDurationMin,
        totalAmount: totalAmount.toFixed(2),
        status: 'REQUESTED',
        clientRefLatitude: dto.clientRefLatitude,
        clientRefLongitude: dto.clientRefLongitude,
        proResponseDeadline: new Date(Date.now() + this.proResponseTtlMin * 60_000),
        qrCode: randomUUID(),
        confirmationCode: randomBytes(5).toString('hex'),
        services: {
          create: services.map((s, i) => ({
            serviceId: s.id,
            nameSnapshot: s.name,
            durationMinSnapshot: s.durationMin,
            priceSnapshot: s.price,
            position: i,
          })),
        },
      },
      include: { services: true },
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'APPOINTMENT_REQUESTED',
      entityType: 'Appointment',
      entityId: appointment.id,
    });
    await this.notifications.notify({
      userId: professional.userId,
      type: 'APPOINTMENT_REQUEST',
      title: 'Nuevo turno solicitado',
      body: `Un cliente pidió turno para el ${formatWhen(start)}. Proponé un lugar antes de que venza.`,
      relatedEntity: 'Appointment',
      relatedId: appointment.id,
    });
    return appointment;
  }

  async listMineAsClient(userId: string) {
    const client = await this.requireClient(userId);
    return this.prisma.appointment.findMany({
      where: { clientId: client.id },
      orderBy: { startDatetime: 'desc' },
      take: 100,
      include: {
        services: true,
        professional: { select: { publicSlug: true, user: { select: { firstName: true, lastName: true } } } },
        proposedVenue: {
          select: { id: true, name: true, address: true, city: true, lat: true, lng: true },
        },
      },
    });
  }

  async listIncomingAsPro(userId: string) {
    const pro = await this.requireProfessional(userId);
    const appts = await this.prisma.appointment.findMany({
      where: { professionalId: pro.id, status: { in: ['REQUESTED', 'RENEGOTIATING'] } },
      orderBy: { startDatetime: 'asc' },
      take: 100,
      // Solo el nombre de pila del cliente (mismo criterio de minimización que en reseñas públicas).
      include: { services: true, client: { select: { user: { select: { firstName: true } } } } },
    });
    // El pro NO ve la ubicación de referencia del cliente ni los códigos de verificación.
    return appts.map((a) => this.stripClientPII(a));
  }

  // -------------------------------------- profesional: ver opciones y proponer

  /** Venues activos con espacio disponible en ese horario, rankeados por cercanía al cliente. */
  async availableVenues(userId: string, appointmentId: string) {
    const pro = await this.requireProfessional(userId);
    const appt = await this.loadForPro(appointmentId, pro.id);

    const spaces = await this.prisma.space.findMany({
      where: { status: 'ACTIVE', venue: { status: 'ACTIVE' } },
      include: { venue: true, availability: true, exceptions: true },
      take: 300,
    });

    const options = [];
    for (const space of spaces) {
      if (!isWithinWeeklyAvailability(space, appt.startDatetime, appt.endDatetime)) {
        continue;
      }
      const stationed = await this.bookings.findStationed(
        pro.id,
        space.id,
        appt.startDatetime,
        appt.endDatetime,
      );
      // Si NO está estacionado, el espacio debe estar libre. Si está estacionado, es su propio bloque.
      if (!stationed && (await this.hasOverlap(space.id, appt.startDatetime, appt.endDatetime))) {
        continue;
      }
      const distanceKm = this.distanceToClient(space.venue, appt);
      options.push({
        venueId: space.venue.id,
        venueName: space.venue.name,
        address: space.venue.address,
        spaceId: space.id,
        spaceName: space.name,
        basePriceHour: space.basePriceHour,
        stationed: stationed !== null, // recomendado: sin alquiler extra
        distanceKm,
      });
    }
    // Más cercanos primero (los estacionados, a igual distancia, ya vienen marcados).
    options.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    return options;
  }

  async proposeLocation(userId: string, appointmentId: string, dto: ProposeLocationDto) {
    const pro = await this.requireProfessional(userId);
    const appt = await this.loadForPro(appointmentId, pro.id);
    if (appt.status !== 'REQUESTED' && appt.status !== 'RENEGOTIATING') {
      throw new BadRequestException('El turno no está en estado para proponer');
    }

    const space = await this.prisma.space.findUnique({
      where: { id: dto.spaceId },
      include: { venue: true, availability: true, exceptions: true },
    });
    if (
      !space ||
      space.venueId !== dto.venueId ||
      space.status !== 'ACTIVE' ||
      space.venue.status !== 'ACTIVE'
    ) {
      throw new NotFoundException('Espacio/venue no disponible');
    }
    if (!isWithinWeeklyAvailability(space, appt.startDatetime, appt.endDatetime)) {
      throw new BadRequestException('El espacio no atiende en ese horario');
    }

    const stationed = await this.bookings.findStationed(
      pro.id,
      space.id,
      appt.startDatetime,
      appt.endDatetime,
    );
    const expiresAt = new Date(Date.now() + this.holdTtlMin * 60_000);
    const distanceKm = this.distanceToClient(space.venue, appt);

    let result;
    try {
      result = await retryOnTransient(() =>
        this.prisma.$transaction(async (tx) => {
          let spaceBookingId: string;
          if (stationed) {
            // Modo estacionado: reusa el bloque que el pro ya alquiló (sin alquiler nuevo).
            spaceBookingId = stationed.id;
          } else {
            // Renegociación: libera el HELD previo de este turno antes de crear el nuevo
            // (misma tx → no se auto-colisiona en la EXCLUDE).
            if (appt.spaceBookingId) {
              await this.bookings.releaseHeld(appt.spaceBookingId, tx);
            }
            const hours = round2(
              (appt.endDatetime.getTime() - appt.startDatetime.getTime()) / 3_600_000,
            );
            const pricePerHour = round2(space.basePriceHour.toString());
            spaceBookingId = await this.bookings.createBooking(
              {
                spaceId: space.id,
                professionalId: pro.id,
                start: appt.startDatetime,
                end: appt.endDatetime,
                bookedHours: hours.toFixed(2),
                pricePerHour: pricePerHour.toFixed(2),
                totalAmount: pricePerHour.mul(hours).toFixed(2),
                status: 'HELD',
                holdExpiresAt: expiresAt,
              },
              tx,
            );
          }

          // Flip → LOCATION_PROPOSED (puede chocar appointment_professional_no_overlap).
          await tx.appointment.update({
            where: { id: appt.id },
            data: {
              status: 'LOCATION_PROPOSED',
              spaceBookingId,
              proposedVenueId: space.venue.id,
              clientResponseDeadline: expiresAt,
            },
          });
          const proposal = await tx.appointmentProposal.create({
            data: {
              appointmentId: appt.id,
              professionalId: pro.id,
              venueId: space.venue.id,
              proposedStart: appt.startDatetime,
              proposedEnd: appt.endDatetime,
              distanceKm,
              status: 'PROPOSED',
              expiresAt,
            },
          });
          await this.audit.log(
            {
              actorUserId: userId,
              action: 'LOCATION_PROPOSED',
              entityType: 'Appointment',
              entityId: appt.id,
              after: { venueId: space.venue.id, spaceId: space.id, stationed: stationed !== null },
            },
            tx,
          );
          return proposal;
        }),
      );
    } catch (e) {
      if (isExcludeConflict(e)) {
        throw new ConflictException('Ya tenés un turno propuesto/confirmado a esa hora');
      }
      throw e;
    }

    // Post-commit, best-effort: avisar al cliente con el local propuesto + distancia.
    const clientUserId = await this.clientUserId(appt.clientId);
    if (clientUserId) {
      const distance = distanceKm !== null ? ` (a ${distanceKm} km)` : '';
      await this.notifications.notify({
        userId: clientUserId,
        type: 'LOCATION_PROPOSED',
        title: 'Te propusieron un lugar',
        body: `${space.venue.name}${distance}. Aceptá antes de que venza la propuesta.`,
        relatedEntity: 'Appointment',
        relatedId: appt.id,
      });
    }
    return result;
  }

  // ----------------------------------------------- cliente: aceptar / rechazar

  async respond(userId: string, appointmentId: string, dto: RespondProposalDto) {
    const client = await this.requireClient(userId);
    const appt = await this.loadForClient(appointmentId, client.id);
    if (appt.status !== 'LOCATION_PROPOSED') {
      throw new BadRequestException('El turno no tiene una propuesta pendiente');
    }
    if (appt.clientResponseDeadline && appt.clientResponseDeadline.getTime() <= Date.now()) {
      await this.releaseAndRenegotiate(appt);
      throw new BadRequestException('La propuesta venció');
    }
    return dto.accept
      ? this.confirm(appt, userId, dto.cardToken, dto.redemptionId, dto.promoCode)
      : this.releaseAndRenegotiate(appt, userId);
  }

  private async confirm(
    appt: Appointment,
    actorUserId: string | null,
    cardToken?: string,
    redemptionId?: string,
    promoCode?: string,
  ) {
    // Pago del servicio (Paso 5): si el cliente envió tarjeta, autorizamos ANTES de confirmar
    // (gatea el pago). Si la confirmación falla luego (slot/estado), se anula la autorización.
    let serviceTx: { id: string } | null = null;
    if (cardToken && actorUserId) {
      const payer = await this.prisma.user.findUnique({
        where: { id: actorUserId },
        select: { email: true },
      });
      serviceTx = await this.payments.authorizeAppointmentService(
        appt.id,
        cardToken,
        payer?.email ?? '',
        redemptionId,
        promoCode,
      );
    }
    let result;
    try {
      result = await retryOnTransient(() =>
        this.prisma.$transaction(async (tx) => {
          const sb = appt.spaceBookingId
            ? await tx.spaceBooking.findUnique({ where: { id: appt.spaceBookingId } })
            : null;
          if (!sb) {
            throw new BadRequestException('Sin reserva de espacio asociada');
          }
          if (sb.status === 'HELD') {
            const ok = await this.bookings.confirmHeld(sb.id, tx);
            if (!ok) {
              throw new ConflictException('El hold venció o ya no está disponible');
            }
          }
          // CAS del turno: sólo si SIGUE LOCATION_PROPOSED. Cierra el doble-confirm concurrente
          // (sobre todo en el camino estacionado, donde no hay CAS de hold) y el confirm-after-
          // cancel (si el sweep ya lo movió). El flip además puede chocar appointment_client_no_overlap.
          const flipped = await tx.appointment.updateMany({
            where: { id: appt.id, status: 'LOCATION_PROPOSED' },
            data: { status: 'CONFIRMED' },
          });
          if (flipped.count !== 1) {
            throw new ConflictException('El turno ya no está pendiente de confirmación');
          }
          await tx.appointmentProposal.updateMany({
            where: { appointmentId: appt.id, status: 'PROPOSED' },
            data: { status: 'ACCEPTED', respondedAt: new Date() },
          });
          await this.audit.log(
            {
              actorUserId,
              action: 'APPOINTMENT_CONFIRMED',
              entityType: 'Appointment',
              entityId: appt.id,
            },
            tx,
          );
          // Paso 5: el pago del servicio ya se autorizó ANTES de la tx (arriba). El alquiler
          // (pro→dueño) se captura al completar en metered (por actualHours).
          return { id: appt.id, status: 'CONFIRMED' };
        }),
      );
    } catch (e) {
      // La confirmación falló tras autorizar → anular la autorización, PERO solo si el turno no
      // quedó CONFIRMED por otra request concurrente. La autorización se dedup por
      // idempotencyKey (svc-auth-<appt>), así que dos accepts simultáneos comparten la MISMA
      // Transaction: si el ganador ya confirmó, el perdedor NO debe anular ese pago compartido
      // (si no, quedaría un turno CONFIRMED pero sin cobro).
      if (serviceTx) {
        const current = await this.prisma.appointment.findUnique({
          where: { id: appt.id },
          select: { status: true },
        });
        if (current?.status !== 'CONFIRMED') {
          await this.payments.cancelAuthorization(serviceTx.id).catch(() => undefined);
          // Liberar la reserva de la promo del pro (no consumir su tope por un turno que no se confirmó).
          await this.payments.releaseServicePromo(appt.id).catch(() => undefined);
        }
      }
      if (isExcludeConflict(e)) {
        throw new ConflictException('Ya tenés un turno confirmado a esa hora');
      }
      throw e;
    }

    // Post-commit, best-effort: confirmar a ambas partes + programar recordatorios al cliente.
    const { clientUserId, proUserId } = await this.userIdsFor(appt);
    const when = formatWhen(appt.startDatetime);
    if (clientUserId) {
      await this.notifications.notify({
        userId: clientUserId,
        type: 'APPOINTMENT_CONFIRMED',
        title: 'Turno confirmado',
        body: `Tu turno del ${when} quedó confirmado.`,
        relatedEntity: 'Appointment',
        relatedId: appt.id,
      });
    }
    if (proUserId) {
      await this.notifications.notify({
        userId: proUserId,
        type: 'APPOINTMENT_CONFIRMED',
        title: 'Turno confirmado',
        body: `El cliente confirmó el turno del ${when}.`,
        relatedEntity: 'Appointment',
        relatedId: appt.id,
      });
    }
    await this.notifications.scheduleAppointmentReminders(appt.id, appt.startDatetime);
    return result;
  }

  private async releaseAndRenegotiate(appt: Appointment, actorUserId: string | null = null) {
    const rounds = appt.renegotiationCount + 1;
    const nextStatus = rounds > this.maxRounds ? 'CANCELLED' : 'RENEGOTIATING';
    const processed = await retryOnTransient(() =>
      this.prisma.$transaction(async (tx) => {
        // CAS: sólo procede si sigue LOCATION_PROPOSED (evita doble proceso reject + sweep).
        const flipped = await tx.appointment.updateMany({
          where: { id: appt.id, status: 'LOCATION_PROPOSED' },
          data: {
            status: nextStatus,
            renegotiationCount: rounds,
            spaceBookingId: null,
            proposedVenueId: null,
            clientResponseDeadline: null,
            // Al volver a RENEGOTIATING la pelota es del profesional otra vez, así que
            // arranca una ventana nueva igual que la de REQUESTED. Sin esto el turno
            // conservaba el deadline original —ya vencido— y, como el barrido tampoco
            // miraba este estado, quedaba trabado para siempre en la bandeja.
            ...(nextStatus === 'RENEGOTIATING'
              ? { proResponseDeadline: new Date(Date.now() + this.proResponseTtlMin * 60_000) }
              : {}),
          },
        });
        if (flipped.count !== 1) {
          return false;
        }
        if (appt.spaceBookingId) {
          // Libera el HELD (si era negociado). Un bloque estacionado (CONFIRMED) NO se toca.
          await this.bookings.releaseHeld(appt.spaceBookingId, tx);
        }
        await tx.appointmentProposal.updateMany({
          where: { appointmentId: appt.id, status: 'PROPOSED' },
          data: { status: 'REJECTED', respondedAt: new Date() },
        });
        await this.audit.log(
          {
            actorUserId,
            action:
              nextStatus === 'CANCELLED' ? 'APPOINTMENT_CANCELLED' : 'APPOINTMENT_RENEGOTIATING',
            entityType: 'Appointment',
            entityId: appt.id,
          },
          tx,
        );
        return true;
      }),
    );

    if (!processed) {
      // Otro proceso ya lo movió: devolver el estado actual sin re-procesar.
      const current = await this.prisma.appointment.findUnique({
        where: { id: appt.id },
        select: { id: true, status: true },
      });
      return current ?? { id: appt.id, status: nextStatus };
    }

    // Post-commit, best-effort.
    const when = formatWhen(appt.startDatetime);
    if (nextStatus === 'CANCELLED') {
      await this.notifications.cancelAppointmentReminders(appt.id);
      const { clientUserId, proUserId } = await this.userIdsFor(appt);
      for (const userId of [clientUserId, proUserId].filter((u): u is string => !!u)) {
        await this.notifications.notify({
          userId,
          type: 'APPOINTMENT_CANCELLED',
          title: 'Turno cancelado',
          body: `El turno del ${when} se canceló tras agotar las rondas de renegociación.`,
          relatedEntity: 'Appointment',
          relatedId: appt.id,
        });
      }
    } else {
      // RENEGOTIATING: el cliente rechazó o venció → el profesional debe re-proponer.
      const proUserId = await this.proUserId(appt.professionalId);
      if (proUserId) {
        await this.notifications.notify({
          userId: proUserId,
          type: 'APPOINTMENT_REQUEST',
          title: 'Proponé otro lugar',
          body: `El cliente no aceptó la propuesta del turno del ${when}. Proponé otra opción.`,
          relatedEntity: 'Appointment',
          relatedId: appt.id,
        });
      }
    }
    return { id: appt.id, status: nextStatus };
  }

  /** Estados desde los que todavía tiene sentido cancelar. */
  private static readonly CANCELLABLE: Appointment['status'][] = [
    'REQUESTED',
    'LOCATION_PROPOSED',
    'RENEGOTIATING',
    'CONFIRMED',
  ];

  /**
   * Cancelación explícita, por el cliente o por el profesional.
   *
   * Faltaba: hasta ahora un turno sólo moría por vencimiento o por agotar las rondas de
   * renegociación, así que quien se arrepentía no tenía salida y el slot quedaba tomado.
   *
   * Libera el hold (si el bloque era negociado; uno estacionado del profesional NO se toca,
   * porque él lo alquiló igual) y avisa a la otra parte.
   */
  async cancelAppointment(userId: string, appointmentId: string, reason?: string) {
    const [client, pro] = await Promise.all([
      this.prisma.clientProfile.findUnique({ where: { userId } }),
      this.prisma.professionalProfile.findUnique({ where: { userId } }),
    ]);
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }

    const isClientOwner = !!client && client.id === appt.clientId;
    const isProOwner = !!pro && pro.id === appt.professionalId;
    if (!isClientOwner && !isProOwner) {
      throw new ForbiddenException('No es tu turno');
    }
    if (!AppointmentService.CANCELLABLE.includes(appt.status)) {
      throw new BadRequestException('Este turno ya no se puede cancelar');
    }

    const processed = await retryOnTransient(() =>
      this.prisma.$transaction(async (tx) => {
        // CAS sobre el estado leído: si el job de vencimientos ya lo movió, no lo pisamos.
        const flipped = await tx.appointment.updateMany({
          where: { id: appt.id, status: appt.status },
          data: {
            status: 'CANCELLED',
            spaceBookingId: null,
            proposedVenueId: null,
            clientResponseDeadline: null,
          },
        });
        if (flipped.count !== 1) {
          return false;
        }
        if (appt.spaceBookingId) {
          await this.bookings.releaseHeld(appt.spaceBookingId, tx);
        }
        await tx.appointmentProposal.updateMany({
          where: { appointmentId: appt.id, status: 'PROPOSED' },
          data: { status: 'REJECTED', respondedAt: new Date() },
        });
        await this.audit.log(
          {
            actorUserId: userId,
            action: 'APPOINTMENT_CANCELLED',
            entityType: 'Appointment',
            entityId: appt.id,
            before: { status: appt.status },
            after: { status: 'CANCELLED', reason: reason ?? null },
          },
          tx,
        );
        return true;
      }),
    );

    if (!processed) {
      const current = await this.prisma.appointment.findUnique({
        where: { id: appt.id },
        select: { id: true, status: true },
      });
      return current ?? { id: appt.id, status: 'CANCELLED' as const };
    }

    await this.notifications.cancelAppointmentReminders(appt.id);
    const { clientUserId, proUserId } = await this.userIdsFor(appt);
    // Sólo se le avisa a la contraparte: quien cancela ya lo sabe.
    const target = isClientOwner ? proUserId : clientUserId;
    if (target) {
      await this.notifications.notify({
        userId: target,
        type: 'APPOINTMENT_CANCELLED',
        title: 'Turno cancelado',
        body: `${isClientOwner ? 'El cliente' : 'El profesional'} canceló el turno del ${formatWhen(
          appt.startDatetime,
        )}.`,
        relatedEntity: 'Appointment',
        relatedId: appt.id,
      });
    }
    return { id: appt.id, status: 'CANCELLED' as const };
  }

  /**
   * "Ya llegué": el cliente avisa que está en el local.
   *
   * No cambia el estado del turno —eso lo maneja el check-in del alquiler, que es lo que
   * dispara el cobro— pero le llega el aviso al profesional, que es lo único que el cliente
   * necesita en ese momento. Queda en AuditLog con timestamp por si hay disputa.
   */
  async markArrived(userId: string, appointmentId: string) {
    const client = await this.requireClient(userId);
    const appt = await this.loadForClient(appointmentId, client.id);
    if (appt.status !== 'CONFIRMED' && appt.status !== 'IN_PROGRESS') {
      throw new BadRequestException('El turno todavía no está confirmado');
    }

    const arrivedAt = new Date();
    await this.audit.log({
      actorUserId: userId,
      action: 'CLIENT_ARRIVED',
      entityType: 'Appointment',
      entityId: appt.id,
      after: { arrivedAt: arrivedAt.toISOString() },
    });

    const proUserId = await this.proUserId(appt.professionalId);
    if (proUserId) {
      await this.notifications.notify({
        userId: proUserId,
        type: 'REMINDER',
        title: 'Tu cliente llegó',
        body: `El cliente del turno de las ${formatWhen(appt.startDatetime)} ya está en el local.`,
        relatedEntity: 'Appointment',
        relatedId: appt.id,
      });
    }
    return { id: appt.id, arrivedAt: arrivedAt.toISOString() };
  }

  /**
   * Barrido de deadlines (lo llama el job): REQUESTED vencido → EXPIRED; LOCATION_PROPOSED
   * vencido → libera el HELD y va a RENEGOTIATING (o CANCELLED si se pasó de rondas);
   * RENEGOTIATING vencido → CANCELLED.
   */
  async sweepExpiredDeadlines(): Promise<{
    expiredRequests: number;
    renegotiated: number;
    abandonedRenegotiations: number;
  }> {
    const now = new Date();
    const expiredRequests = (
      await this.prisma.appointment.updateMany({
        where: { status: 'REQUESTED', proResponseDeadline: { lte: now } },
        data: { status: 'EXPIRED' },
      })
    ).count;

    const staleProposals = await this.prisma.appointment.findMany({
      where: { status: 'LOCATION_PROPOSED', clientResponseDeadline: { lte: now } },
      take: 200,
    });
    let renegotiated = 0;
    for (const appt of staleProposals) {
      await this.releaseAndRenegotiate(appt);
      renegotiated += 1;
    }

    // RENEGOTIATING vencido: el profesional tuvo su ventana para re-proponer y la dejó
    // pasar. Nadie más puede mover el turno desde acá —el cliente no tiene nada que
    // aceptar y no hay HELD que liberar, porque `releaseAndRenegotiate` ya lo soltó— así
    // que sin este barrido quedaba colgado indefinidamente en la bandeja del profesional
    // y en los turnos activos del cliente. Se cierra como CANCELLED, igual que cuando se
    // agotan las rondas de renegociación.
    const abandonedRenegotiations = (
      await this.prisma.appointment.updateMany({
        where: { status: 'RENEGOTIATING', proResponseDeadline: { lte: now } },
        data: { status: 'CANCELLED' },
      })
    ).count;

    return { expiredRequests, renegotiated, abandonedRenegotiations };
  }

  async getOne(userId: string, appointmentId: string) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        services: true,
        proposals: { orderBy: { createdAt: 'desc' } },
        professional: { select: { publicSlug: true, user: { select: { firstName: true, lastName: true } } } },
        proposedVenue: {
          select: { id: true, name: true, address: true, city: true, lat: true, lng: true },
        },
        client: { select: { user: { select: { firstName: true } } } },
      },
    });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }
    const [client, pro] = await Promise.all([
      this.prisma.clientProfile.findUnique({ where: { userId } }),
      this.prisma.professionalProfile.findUnique({ where: { userId } }),
    ]);
    const isClientOwner = !!client && client.id === appt.clientId;
    const isProOwner = !!pro && pro.id === appt.professionalId;
    if (!isClientOwner && !isProOwner) {
      throw new ForbiddenException('No es tu turno');
    }
    // El cliente ve su turno completo (datos propios); el profesional NO ve la ubicación de
    // referencia ni los códigos de verificación del cliente.
    return isClientOwner ? appt : this.stripClientPII(appt);
  }

  /** Quita PII del cliente (ubicación de referencia + códigos) de la vista del profesional. */
  private stripClientPII<
    T extends {
      clientRefLatitude?: unknown;
      clientRefLongitude?: unknown;
      qrCode?: unknown;
      confirmationCode?: unknown;
    },
  >(appt: T): Omit<T, 'clientRefLatitude' | 'clientRefLongitude' | 'qrCode' | 'confirmationCode'> {
    const { clientRefLatitude, clientRefLongitude, qrCode, confirmationCode, ...rest } = appt;
    return rest;
  }

  // ------------------------------------------------------------- internals

  /**
   * Verifica que [start, end) entre completo en una franja de atención del profesional.
   *
   * Si el profesional todavía no cargó horarios no bloqueamos: sería romper a todos los
   * perfiles que ya existen. En ese caso sólo exigimos una franja horaria sensata, para que
   * no entren turnos a las 3 de la mañana.
   */
  private async assertWithinWorkingHours(
    professionalId: string,
    start: Date,
    end: Date,
  ): Promise<void> {
    const startLocal = DateTime.fromJSDate(start).setZone(BUSINESS_TZ);
    const endLocal = DateTime.fromJSDate(end).setZone(BUSINESS_TZ);

    const franjas = await this.prisma.professionalAvailability.findMany({
      where: { professionalId, isAvailable: true },
    });

    if (franjas.length === 0) {
      const from = startLocal.hour * 60 + startLocal.minute;
      const to = endLocal.hour * 60 + endLocal.minute;
      if (from < DEFAULT_OPEN_MIN || to > DEFAULT_CLOSE_MIN || to <= from) {
        throw new BadRequestException(
          'Ese horario está fuera del horario de atención. Elegí uno entre las 8 y las 22.',
        );
      }
      return;
    }

    // Un turno no puede cruzar la medianoche: partiría la franja en dos días distintos.
    if (!startLocal.hasSame(endLocal, 'day')) {
      throw new BadRequestException('El turno no puede cruzar la medianoche');
    }

    const delDia = franjas.filter((f) => f.dayOfWeek === startLocal.weekday % 7);
    const from = startLocal.hour * 60 + startLocal.minute;
    const to = endLocal.hour * 60 + endLocal.minute;
    const entra = delDia.some((f) => {
      const [oh, om] = f.startTime.split(':').map(Number);
      const [ch, cm] = f.endTime.split(':').map(Number);
      return from >= oh * 60 + om && to <= ch * 60 + cm;
    });
    if (!entra) {
      throw new BadRequestException('El profesional no atiende en ese horario. Elegí otro.');
    }
  }

  private async requireClient(userId: string): Promise<ClientProfile> {
    const client = await this.prisma.clientProfile.findUnique({ where: { userId } });
    if (!client) {
      throw new ForbiddenException('No tenés perfil de cliente');
    }
    return client;
  }

  private async requireProfessional(userId: string): Promise<ProfessionalProfile> {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!pro) {
      throw new ForbiddenException('No tenés perfil profesional');
    }
    return pro;
  }

  /** userId del cliente dueño de un ClientProfile (para notificar). */
  private async clientUserId(clientProfileId: string): Promise<string | null> {
    const c = await this.prisma.clientProfile.findUnique({
      where: { id: clientProfileId },
      select: { userId: true },
    });
    return c?.userId ?? null;
  }

  /** userId del profesional dueño de un ProfessionalProfile (para notificar). */
  private async proUserId(professionalProfileId: string): Promise<string | null> {
    const p = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { userId: true },
    });
    return p?.userId ?? null;
  }

  private async userIdsFor(
    appt: Appointment,
  ): Promise<{ clientUserId: string | null; proUserId: string | null }> {
    const [clientUserId, proUserId] = await Promise.all([
      this.clientUserId(appt.clientId),
      this.proUserId(appt.professionalId),
    ]);
    return { clientUserId, proUserId };
  }

  private async loadForPro(appointmentId: string, professionalId: string): Promise<Appointment> {
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }
    if (appt.professionalId !== professionalId) {
      throw new ForbiddenException('No es tu turno');
    }
    return appt;
  }

  private async loadForClient(appointmentId: string, clientId: string): Promise<Appointment> {
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appt) {
      throw new NotFoundException('Turno no encontrado');
    }
    if (appt.clientId !== clientId) {
      throw new ForbiddenException('No es tu turno');
    }
    return appt;
  }

  private async hasOverlap(spaceId: string, start: Date, end: Date): Promise<boolean> {
    const conflict = await this.prisma.spaceBooking.findFirst({
      where: {
        spaceId,
        status: { in: ACTIVE_SPACE_STATUSES },
        startDatetime: { lt: end },
        endDatetime: { gt: start },
      },
      select: { id: true },
    });
    return conflict !== null;
  }

  private distanceToClient(
    venue: { lat: unknown; lng: unknown },
    appt: Appointment,
  ): number | null {
    if (appt.clientRefLatitude === null || appt.clientRefLongitude === null) {
      return null;
    }
    const km = haversineKm(
      Number(venue.lat),
      Number(venue.lng),
      Number(appt.clientRefLatitude),
      Number(appt.clientRefLongitude),
    );
    return Number(km.toFixed(2));
  }
}
