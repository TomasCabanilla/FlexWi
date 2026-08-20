import { PrismaClient } from '@prisma/client';

/**
 * Prueba de concurrencia a nivel DB (CLAUDE.md §5/§8): N inserciones simultáneas de
 * SpaceBooking solapadas sobre el MISMO espacio y horario. La constraint EXCLUDE
 * `space_booking_no_overlap` debe dejar entrar SOLO UNA; el resto viola 23P01.
 *
 * Se inserta por $executeRaw (el patrón que usará el repositorio de booking) para que la
 * violación llegue como error con 23P01 — un prisma.create() tipado NO lo surface como P2002.
 *
 * Nota: la versión HTTP (N confirmaciones concurrentes → 1×201, N-1×409) se agrega en
 * Paso 4 cuando exista el endpoint de booking. Acá probamos la defensa de fondo: la constraint.
 */
describe('Booking concurrency — EXCLUDE space_booking_no_overlap (e2e)', () => {
  const prisma = new PrismaClient();
  let spaceId: string;
  let professionalId: string;

  beforeAll(async () => {
    const stamp = Date.now();
    const owner = await prisma.user.create({
      data: {
        email: `owner-${stamp}@flexwi.test`,
        firstName: 'Owner',
        lastName: 'Test',
        ownerProfile: { create: { businessName: 'Salón Test' } },
      },
      include: { ownerProfile: true },
    });
    const venue = await prisma.venue.create({
      data: {
        ownerId: owner.ownerProfile!.id,
        name: 'Venue Test',
        address: 'Calle 123',
        city: 'CABA',
        lat: '-34.603700',
        lng: '-58.381600',
      },
    });
    const space = await prisma.space.create({
      data: {
        venueId: venue.id,
        name: 'Sillón 1',
        spaceType: 'CHAIR',
        basePriceHour: '1000.00',
      },
    });
    const pro = await prisma.user.create({
      data: {
        email: `pro-${stamp}@flexwi.test`,
        firstName: 'Pro',
        lastName: 'Test',
        professionalProfile: { create: { publicSlug: `pro-${stamp}` } },
      },
      include: { professionalProfile: true },
    });

    spaceId = space.id;
    professionalId = pro.professionalProfile!.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('N inserciones simultáneas sobre el mismo slot → solo una entra, el resto 23P01', async () => {
    const N = 8;
    const start = '2030-01-01T10:00:00.000Z';
    const end = '2030-01-01T11:00:00.000Z';

    const insertOne = () =>
      prisma.$executeRawUnsafe(
        `INSERT INTO "SpaceBooking"
           (id, "spaceId", "professionalId", "startDatetime", "endDatetime",
            "bookedHours", "pricePerHour", "totalAmount", status, "updatedAt")
         VALUES
           (gen_random_uuid(), $1, $2, $3::timestamptz, $4::timestamptz,
            1, 1000, 1000, 'HELD', now())`,
        spaceId,
        professionalId,
        start,
        end,
      );

    const results = await Promise.allSettled(Array.from({ length: N }, () => insertOne()));

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const conflicts = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(succeeded).toHaveLength(1);
    expect(conflicts).toHaveLength(N - 1);
    for (const c of conflicts) {
      const message = String(c.reason?.message ?? c.reason ?? '');
      expect(message).toMatch(/23P01|exclusion constraint/i);
    }
  });

  it('un slot no-solapado en el mismo espacio sí entra', async () => {
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "SpaceBooking"
           (id, "spaceId", "professionalId", "startDatetime", "endDatetime",
            "bookedHours", "pricePerHour", "totalAmount", status, "updatedAt")
         VALUES
           (gen_random_uuid(), $1, $2, $3::timestamptz, $4::timestamptz,
            1, 1000, 1000, 'HELD', now())`,
        spaceId,
        professionalId,
        '2030-01-01T12:00:00.000Z',
        '2030-01-01T13:00:00.000Z',
      ),
    ).resolves.toBe(1);
  });
});
