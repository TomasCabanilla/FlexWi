import { PrismaClient } from '@prisma/client';

/**
 * Acepta Paso 0: las 3 constraints EXCLUDE anti-double-booking deben existir en la DB
 * de test. Si faltan, todo el test de concurrencia (Paso 4) sería un falso verde.
 */
describe('EXCLUDE constraints (e2e)', () => {
  const prisma = new PrismaClient();

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('las 3 constraints existen en pg_constraint', async () => {
    const rows = await prisma.$queryRaw<Array<{ conname: string }>>`
      SELECT conname FROM pg_constraint
      WHERE conname IN (
        'space_booking_no_overlap',
        'appointment_professional_no_overlap',
        'appointment_client_no_overlap'
      )`;
    const names = rows.map((r) => r.conname).sort();
    expect(names).toEqual([
      'appointment_client_no_overlap',
      'appointment_professional_no_overlap',
      'space_booking_no_overlap',
    ]);
  });

  it('btree_gist está instalada', async () => {
    const rows = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'btree_gist'`;
    expect(rows).toHaveLength(1);
  });
});
