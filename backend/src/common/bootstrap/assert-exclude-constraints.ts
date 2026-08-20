import { Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const REQUIRED_CONSTRAINTS = [
  'space_booking_no_overlap',
  'appointment_professional_no_overlap',
  'appointment_client_no_overlap',
];

/**
 * Red de seguridad de arranque (fail-fast): verifica que las 3 constraints EXCLUDE
 * anti-double-booking existan en la DB. Si un deploy a Railway se salteó la migración
 * de concurrencia, la app NO debe servir tráfico sin esa protección (CLAUDE.md §5).
 */
export async function assertExcludeConstraints(prisma: PrismaService): Promise<void> {
  const logger = new Logger('ExcludeConstraints');
  const rows = await prisma.$queryRaw<Array<{ conname: string }>>`
    SELECT conname FROM pg_constraint
    WHERE conname IN (
      'space_booking_no_overlap',
      'appointment_professional_no_overlap',
      'appointment_client_no_overlap'
    )`;

  const found = new Set(rows.map((r) => r.conname));
  const missing = REQUIRED_CONSTRAINTS.filter((c) => !found.has(c));

  if (missing.length > 0) {
    throw new Error(
      `Faltan constraints EXCLUDE anti-double-booking: ${missing.join(', ')}. ` +
        'Aplicá la migración de concurrencia (npm run db:setup) antes de arrancar.',
    );
  }
  logger.log(`Constraints EXCLUDE verificadas: ${REQUIRED_CONSTRAINTS.join(', ')}`);
}
