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

  /** Reserva CONFIRMED del pro en ese espacio que cubre [start,end] (modo estacionado). */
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
        status: 'CONFIRMED',
        startDatetime: { lte: start },
        endDatetime: { gte: end },
      },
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
