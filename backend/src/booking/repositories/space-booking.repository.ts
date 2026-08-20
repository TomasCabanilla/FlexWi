import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, SpaceBooking, SpaceBookingStatus } from '@prisma/client';
import { isExcludeConflict } from '../../common/filters/prisma-exception.filter';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateBookingInput {
  spaceId: string;
  professionalId: string;
  start: Date;
  end: Date;
  bookedHours: string;
  pricePerHour: string;
  totalAmount: string;
  status: SpaceBookingStatus;
  holdExpiresAt: Date | null;
}

@Injectable()
export class SpaceBookingRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Inserta la reserva por SQL crudo y captura la violación de la constraint EXCLUDE
   * (Postgres 23P01) → 409. Es el ÚNICO patrón válido anti-double-booking (CLAUDE.md §5):
   * NO "consultar libre y después insertar". Un prisma.create() tipado NO surface 23P01
   * de forma confiable, por eso va por $queryRaw. Acepta un tx opcional para componer
   * la rotación de renegociación en una sola transacción.
   */
  async createBooking(
    input: CreateBookingInput,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<string> {
    try {
      const rows = await client.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "SpaceBooking"
          (id, "spaceId", "professionalId", "startDatetime", "endDatetime",
           "bookedHours", "pricePerHour", "totalAmount", status, "holdExpiresAt", "updatedAt")
        VALUES
          (gen_random_uuid(), ${input.spaceId}, ${input.professionalId},
           ${input.start}, ${input.end},
           ${input.bookedHours}::numeric, ${input.pricePerHour}::numeric,
           ${input.totalAmount}::numeric, ${input.status}::"SpaceBookingStatus",
           ${input.holdExpiresAt}, now())
        RETURNING id`;
      return rows[0].id;
    } catch (e) {
      if (isExcludeConflict(e)) {
        throw new ConflictException('Ese horario ya fue tomado');
      }
      throw e;
    }
  }

  findById(id: string): Promise<SpaceBooking | null> {
    return this.prisma.spaceBooking.findUnique({ where: { id } });
  }

  /** Confirma un HELD aún vigente (compare-and-swap). true si lo confirmó. */
  async confirmHeld(id: string, client: Prisma.TransactionClient = this.prisma): Promise<boolean> {
    const res = await client.spaceBooking.updateMany({
      where: { id, status: 'HELD', holdExpiresAt: { gt: new Date() } },
      data: { status: 'CONFIRMED', holdExpiresAt: null },
    });
    return res.count === 1;
  }

  /** Libera un HELD (→ EXPIRED). Idempotente; sólo afecta si seguía HELD. */
  async releaseHeld(id: string, client: Prisma.TransactionClient = this.prisma): Promise<void> {
    await client.spaceBooking.updateMany({
      where: { id, status: 'HELD' },
      data: { status: 'EXPIRED' },
    });
  }

  /**
   * Reserva del pro en ese espacio que cubre [start,end] (modo estacionado).
   *
   * Incluye IN_PROGRESS y no sólo CONFIRMED: apenas el profesional hace el check-in su
   * bloque pasa a IN_PROGRESS, y si acá sólo se mirara CONFIRMED el espacio en el que está
   * trabajando en ese preciso momento dejaría de reconocerse como propio — se le ofrecería
   * cobrarle el alquiler por segunda vez, o directamente desaparecería de sus opciones por
   * chocar contra su propia reserva.
   */
  findStationed(
    professionalId: string,
    spaceId: string,
    start: Date,
    end: Date,
  ): Promise<SpaceBooking | null> {
    return this.prisma.spaceBooking.findFirst({
      where: {
        professionalId,
        spaceId,
        status: { in: ['CONFIRMED', 'IN_PROGRESS'] },
        startDatetime: { lte: start },
        endDatetime: { gte: end },
      },
    });
  }

  /**
   * Bloques vigentes del pro (dónde va a estar y cuándo), para mostrárselos al cliente.
   *
   * Es lo que convierte "alquilé un lugar" en "me pueden venir a atender acá": sin esto el
   * alquiler sólo existe para el dueño y el cliente nunca se entera de dónde trabaja.
   */
  findActiveStations(professionalIds: string[], now: Date = new Date()) {
    return this.prisma.spaceBooking.findMany({
      where: {
        professionalId: { in: professionalIds },
        status: { in: ['CONFIRMED', 'IN_PROGRESS'] },
        endDatetime: { gte: now },
      },
      include: { space: { include: { venue: true } } },
      orderBy: { startDatetime: 'asc' },
    });
  }

  /** Job: libera todos los HELD vencidos. Devuelve cuántos liberó. */
  async expireStaleHolds(): Promise<number> {
    const res = await this.prisma.spaceBooking.updateMany({
      where: { status: 'HELD', holdExpiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return res.count;
  }

  async cancel(id: string): Promise<void> {
    await this.prisma.spaceBooking.update({ where: { id }, data: { status: 'CANCELLED' } });
  }
}
