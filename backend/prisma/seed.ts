import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

/** Mismos parámetros por defecto que PasswordService (src/auth/password.service.ts). */
const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

const DEMO_PASSWORD = 'Demo123456';

/**
 * Seed de catálogo + cuentas demo (una por rol) para poder probar el frontend de punta a
 * punta sin pasar por verificación de email ni aprobación manual de cada solicitud de rol.
 * Idempotente: usa upsert por email/slug, así se puede correr muchas veces.
 */
/**
 * Horario de atención del profesional: lunes a sábado, 9 a 19.
 * Sin esto el cliente puede pedir turno a cualquier hora (incluida la madrugada) y el
 * selector de horarios no tiene de dónde sacar los slots.
 */
/**
 * Fotos de perfil y de trabajos por rubro. En un marketplace de estética el cliente elige
 * mirando resultados: sin estas imágenes la búsqueda es una lista de iniciales.
 * Se usan URLs de Unsplash porque el storage configurado es el bucket privado de KYC y
 * estas fotos son públicas por diseño.
 */
const FOTOS_POR_RUBRO: Record<string, { avatar: string; trabajos: string[] }> = {
  barberia: {
    avatar: 'https://images.unsplash.com/photo-1503443207922-dff7d543fd0e?w=400&q=80',
    trabajos: [
      'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?w=900&q=80',
      'https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=80',
      'https://images.unsplash.com/photo-1622286342621-4bd786c2447c?w=900&q=80',
    ],
  },
  peluqueria: {
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80',
    trabajos: [
      'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=900&q=80',
      'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=900&q=80',
      'https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?w=900&q=80',
    ],
  },
  manicura: {
    avatar: 'https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?w=400&q=80',
    trabajos: [
      'https://images.unsplash.com/photo-1604654894610-df63bc536371?w=900&q=80',
      'https://images.unsplash.com/photo-1610992015732-2449b76344bc?w=900&q=80',
      'https://images.unsplash.com/photo-1632345031435-8727f6897d53?w=900&q=80',
    ],
  },
  estetica: {
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80',
    trabajos: [
      'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=900&q=80',
      'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?w=900&q=80',
      'https://images.unsplash.com/photo-1596178060810-72f53ce9a65c?w=900&q=80',
    ],
  },
};

/** Carga avatar + galería de trabajos del profesional según su rubro (idempotente). */
async function setProPhotos(professionalId: string, categorySlug: string): Promise<void> {
  const set = FOTOS_POR_RUBRO[categorySlug] ?? FOTOS_POR_RUBRO.barberia;
  await prisma.professionalProfile.update({
    where: { id: professionalId },
    data: { avatarUrl: set.avatar },
  });
  const yaTiene = await prisma.professionalPhoto.count({ where: { professionalId } });
  if (yaTiene > 0) return;
  await prisma.professionalPhoto.createMany({
    data: set.trabajos.map((url, i) => ({ professionalId, url, sortOrder: i })),
  });
}

async function setProAvailability(professionalId: string): Promise<void> {
  const existing = await prisma.professionalAvailability.count({ where: { professionalId } });
  if (existing > 0) return;
  await prisma.professionalAvailability.createMany({
    data: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      professionalId,
      dayOfWeek,
      startTime: '09:00',
      endTime: '19:00',
      isAvailable: true,
    })),
  });
}

async function main(): Promise<void> {
  const categories = [
    { name: 'Peluquería', slug: 'peluqueria' },
    { name: 'Barbería', slug: 'barberia' },
    { name: 'Manicura', slug: 'manicura' },
    { name: 'Estética', slug: 'estetica' },
  ];
  for (const c of categories) {
    await prisma.category.upsert({ where: { slug: c.slug }, update: {}, create: c });
  }
  const barberia = await prisma.category.findUniqueOrThrow({ where: { slug: 'barberia' } });
  console.log(`Seed: ${categories.length} categorías`);

  const passwordHash = await argon2.hash(DEMO_PASSWORD, ARGON2_OPTIONS);
  const now = new Date();

  // ---------------------------------------------------------------- admin
  const admin = await prisma.user.upsert({
    where: { email: 'admin@flexwi.com' },
    update: {},
    create: {
      email: 'admin@flexwi.com',
      passwordHash,
      firstName: 'Ada',
      lastName: 'Admin',
      status: 'ACTIVE',
      activeRole: 'ADMIN',
      emailVerifiedAt: now,
      roleAssignments: {
        create: [
          { role: 'CLIENT', status: 'APPROVED', approvedAt: now },
          { role: 'ADMIN', status: 'APPROVED', approvedAt: now },
        ],
      },
      clientProfile: { create: {} },
    },
  });
  console.log(`Seed: admin ${admin.email}`);

  // ---------------------------------------------------------------- owner
  const owner = await prisma.user.upsert({
    where: { email: 'owner@flexwi.com' },
    update: {},
    create: {
      email: 'owner@flexwi.com',
      passwordHash,
      firstName: 'Olivia',
      lastName: 'Owner',
      status: 'ACTIVE',
      activeRole: 'OWNER',
      emailVerifiedAt: now,
      roleAssignments: {
        create: [
          { role: 'CLIENT', status: 'APPROVED', approvedAt: now },
          { role: 'OWNER', status: 'APPROVED', approvedAt: now },
        ],
      },
      clientProfile: { create: {} },
      ownerProfile: { create: { businessName: 'Estudio Bienestar' } },
    },
    include: { ownerProfile: true },
  });
  const ownerProfile = await prisma.ownerProfile.findUniqueOrThrow({ where: { userId: owner.id } });

  // Locales en barrios reales de CÓRDOBA CAPITAL para que el filtro por cercanía tenga
  // contenido desde ahí. Coordenadas aproximadas de cada barrio.
  const U = (id: string) => `https://images.unsplash.com/photo-${id}?w=900&q=80&auto=format&fit=crop`;
  const VENUES = [
    {
      name: 'Estudio Nueva Córdoba',
      // Nombre de una corrida anterior (demo en Buenos Aires): se RENOMBRA y reubica en vez
      // de crear uno nuevo, así las reservas ya existentes siguen apuntando al mismo local.
      legacyName: 'Estudio Centro',
      address: 'Av. Vélez Sarsfield 1250',
      city: 'Córdoba',
      lat: -31.429,
      lng: -64.188,
      spaces: [
        {
          name: 'Sillón 1',
          spaceType: 'CHAIR' as const,
          basePriceHour: '1500.00',
          categorySlugs: ['barberia', 'peluqueria'],
          photos: [U('1585747860715-2ba37e788b70'), U('1503951914875-452162b0f3f1')],
        },
        {
          name: 'Sillón 2',
          spaceType: 'CHAIR' as const,
          basePriceHour: '1400.00',
          categorySlugs: ['barberia'],
          photos: [U('1521590832167-7bcbfaa6381f')],
        },
      ],
    },
    {
      name: 'Güemes Beauty Studio',
      legacyName: 'Palermo Studio',
      address: 'Belgrano 762, Güemes',
      city: 'Córdoba',
      lat: -31.426,
      lng: -64.193,
      spaces: [
        {
          name: 'Camilla A',
          spaceType: 'ROOM' as const,
          basePriceHour: '2200.00',
          categorySlugs: ['estetica'],
          photos: [U('1544161515-4ab6ce6db874'), U('1600334089648-b0d9d3028eb2')],
        },
        {
          name: 'Estación 1',
          spaceType: 'STATION' as const,
          basePriceHour: '1800.00',
          categorySlugs: ['peluqueria'],
          photos: [U('1560066984-138dadb4c035')],
        },
      ],
    },
    {
      name: 'Cerro Espacio Salud',
      legacyName: 'Belgrano Espacio Salud',
      address: 'Av. Rafael Núñez 4520, Cerro de las Rosas',
      city: 'Córdoba',
      lat: -31.376,
      lng: -64.229,
      spaces: [
        {
          name: 'Consultorio 1',
          spaceType: 'ROOM' as const,
          basePriceHour: '2800.00',
          categorySlugs: ['estetica'],
          photos: [U('1600334089648-b0d9d3028eb2'), U('1522337360788-8b13dee7a37e')],
        },
      ],
    },
    {
      name: 'Centro Coworking Beauty',
      legacyName: 'San Telmo Coworking Beauty',
      address: 'Av. Colón 350, Centro',
      city: 'Córdoba',
      lat: -31.4135,
      lng: -64.186,
      spaces: [
        {
          name: 'Sillón premium',
          spaceType: 'CHAIR' as const,
          basePriceHour: '1900.00',
          categorySlugs: ['barberia', 'peluqueria'],
          photos: [U('1503951914875-452162b0f3f1'), U('1585747860715-2ba37e788b70'), U('1521590832167-7bcbfaa6381f')],
        },
      ],
    },
    {
      name: 'General Paz Nail Room',
      legacyName: null,
      address: 'Av. 24 de Septiembre 920, General Paz',
      city: 'Córdoba',
      lat: -31.413,
      lng: -64.17,
      spaces: [
        {
          name: 'Estación nails',
          spaceType: 'STATION' as const,
          basePriceHour: '1600.00',
          categorySlugs: ['manicura'],
          photos: [U('1604654894610-df63bc536371'), U('1522337360788-8b13dee7a37e')],
        },
      ],
    },
  ];

  let firstVenueName = '';
  let spacesCreated = 0;
  for (const v of VENUES) {
    // Busca por nombre actual y, si no está, por el nombre viejo (para migrar sin duplicar).
    const existing =
      (await prisma.venue.findFirst({ where: { ownerId: ownerProfile.id, name: v.name } })) ??
      (v.legacyName
        ? await prisma.venue.findFirst({ where: { ownerId: ownerProfile.id, name: v.legacyName } })
        : null);

    const data = {
      name: v.name,
      address: v.address,
      city: v.city,
      lat: v.lat,
      lng: v.lng,
      status: 'ACTIVE' as const,
    };
    // Siempre se sincroniza: el seed es la fuente de verdad de la demo, así que si cambian
    // las coordenadas (ej. mudanza de Buenos Aires a Córdoba) los locales se reubican.
    const venueRecord = existing
      ? await prisma.venue.update({ where: { id: existing.id }, data })
      : await prisma.venue.create({ data: { ...data, ownerId: ownerProfile.id } });
    if (!firstVenueName) firstVenueName = venueRecord.name;

    for (const s of v.spaces) {
      const space =
        (await prisma.space.findFirst({ where: { venueId: venueRecord.id, name: s.name } })) ??
        (await prisma.space.create({
          data: {
            venueId: venueRecord.id,
            name: s.name,
            spaceType: s.spaceType,
            basePriceHour: s.basePriceHour,
            autoApprove: true,
            status: 'ACTIVE',
          },
        }));
      spacesCreated += 1;

      // Rubros habilitados del espacio: es lo que permite que un barbero filtre y vea solo
      // sillones de barbería en vez de camillas de estética.
      await prisma.spaceCategory.deleteMany({ where: { spaceId: space.id } });
      for (const slug of s.categorySlugs) {
        const cat = await prisma.category.findUniqueOrThrow({ where: { slug } });
        await prisma.spaceCategory.create({ data: { spaceId: space.id, categoryId: cat.id } });
      }

      // Fotos: se reemplazan para que el seed sea la fuente de verdad de la demo.
      await prisma.spacePhoto.deleteMany({ where: { spaceId: space.id } });
      await prisma.spacePhoto.createMany({
        data: s.photos.map((url, i) => ({
          spaceId: space.id,
          url,
          isPrimary: i === 0,
          sortOrder: i,
        })),
      });

      // Se REEMPLAZA (no "crear si no existe"): si el seed cambia la grilla horaria, los
      // espacios ya creados en una corrida anterior tienen que quedar iguales a los nuevos.
      // Lun–Sáb 09–20 para que casi cualquier horario de prueba caiga dentro.
      await prisma.$transaction([
        prisma.spaceAvailability.deleteMany({ where: { spaceId: space.id } }),
        prisma.spaceAvailability.createMany({
          data: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
            spaceId: space.id,
            dayOfWeek,
            openTime: '09:00',
            closeTime: '20:00',
            isAvailable: true,
            priceMultiplier: 1,
          })),
        }),
      ]);
    }
  }
  console.log(`Seed: owner ${owner.email} · ${VENUES.length} venues · ${spacesCreated} espacios`);

  // ---------------------------------------------------------------- professional
  const professional = await prisma.user.upsert({
    where: { email: 'pro@flexwi.com' },
    update: {},
    create: {
      email: 'pro@flexwi.com',
      passwordHash,
      firstName: 'Pablo',
      lastName: 'Profesional',
      status: 'ACTIVE',
      activeRole: 'PROFESSIONAL',
      emailVerifiedAt: now,
      roleAssignments: {
        create: [
          { role: 'CLIENT', status: 'APPROVED', approvedAt: now },
          { role: 'PROFESSIONAL', status: 'APPROVED', approvedAt: now },
        ],
      },
      clientProfile: { create: {} },
      professionalProfile: {
        create: {
          publicSlug: 'pablo-profesional',
          bio: 'Barbero con 8 años de experiencia. Especialista en cortes clásicos y degradé.',
          validationStatus: 'VERIFIED',
          isVerified: true,
          baseLatitude: -31.429,
          baseLongitude: -64.188,
          serviceRadiusKm: 15,
        },
      },
    },
  });
  const professionalProfile = await prisma.professionalProfile.findUniqueOrThrow({ where: { userId: professional.id } });
  // Idem: reubica a Córdoba si el perfil venía de una corrida anterior.
  await prisma.professionalProfile.update({
    where: { id: professionalProfile.id },
    data: { baseLatitude: -31.429, baseLongitude: -64.188 },
  });

  await prisma.professionalCategory.upsert({
    where: { professionalId_categoryId: { professionalId: professionalProfile.id, categoryId: barberia.id } },
    update: {},
    create: { professionalId: professionalProfile.id, categoryId: barberia.id },
  });

  const services = [
    { name: 'Corte clásico', durationMin: 30, price: '3500.00', isPopular: true },
    { name: 'Corte + barba', durationMin: 45, price: '5000.00', isPopular: false },
  ];
  for (const s of services) {
    const exists = await prisma.professionalService.findFirst({
      where: { professionalId: professionalProfile.id, name: s.name },
    });
    if (!exists) {
      await prisma.professionalService.create({
        data: { ...s, professionalId: professionalProfile.id, categoryId: barberia.id },
      });
    }
  }
  await setProAvailability(professionalProfile.id);
  await setProPhotos(professionalProfile.id, 'barberia');
  console.log(`Seed: profesional ${professional.email} · flexwi.com/pro/${professionalProfile.publicSlug}`);

  // Más profesionales (solo demo del mapa/descubrimiento). Password igual a los demás.
  const EXTRA_PROS = [
    {
      email: 'martina@flexwi.com',
      firstName: 'Martina',
      lastName: 'Gómez',
      slug: 'martina-gomez',
      bio: 'Colorista y estilista. Balayage, mechas y tratamientos de nutrición.',
      categorySlug: 'peluqueria',
      lat: -31.426,
      lng: -64.193,
      verified: true,
      services: [
        { name: 'Corte y peinado', durationMin: 45, price: '6500.00', isPopular: true },
        { name: 'Color completo', durationMin: 120, price: '18000.00', isPopular: false },
      ],
    },
    {
      email: 'lucas@flexwi.com',
      firstName: 'Lucas',
      lastName: 'Ferrari',
      slug: 'lucas-ferrari',
      bio: 'Barbero. Fade, diseño y perfilado de barba con toalla caliente.',
      categorySlug: 'barberia',
      lat: -31.376,
      lng: -64.229,
      verified: true,
      services: [
        { name: 'Fade + barba', durationMin: 50, price: '7000.00', isPopular: true },
        { name: 'Corte simple', durationMin: 30, price: '4200.00', isPopular: false },
      ],
    },
    {
      email: 'sofia@flexwi.com',
      firstName: 'Sofía',
      lastName: 'Ramos',
      slug: 'sofia-ramos',
      bio: 'Manicura y esculpidas en gel. Nail art personalizado.',
      categorySlug: 'manicura',
      lat: -31.4135,
      lng: -64.186,
      verified: true,
      services: [
        { name: 'Semipermanente', durationMin: 60, price: '8500.00', isPopular: true },
        { name: 'Kapping gel', durationMin: 90, price: '13000.00', isPopular: false },
      ],
    },
    {
      email: 'diego@flexwi.com',
      firstName: 'Diego',
      lastName: 'Ibáñez',
      slug: 'diego-ibanez',
      bio: 'Cosmiatra. Limpieza profunda, peeling y tratamientos faciales.',
      categorySlug: 'estetica',
      lat: -31.413,
      lng: -64.17,
      verified: false,
      services: [{ name: 'Limpieza facial profunda', durationMin: 60, price: '11000.00', isPopular: true }],
    },
  ];

  for (const p of EXTRA_PROS) {
    const cat = await prisma.category.findUniqueOrThrow({ where: { slug: p.categorySlug } });
    const u = await prisma.user.upsert({
      where: { email: p.email },
      update: {},
      create: {
        email: p.email,
        passwordHash,
        firstName: p.firstName,
        lastName: p.lastName,
        status: 'ACTIVE',
        activeRole: 'PROFESSIONAL',
        emailVerifiedAt: now,
        roleAssignments: {
          create: [
            { role: 'CLIENT', status: 'APPROVED', approvedAt: now },
            { role: 'PROFESSIONAL', status: 'APPROVED', approvedAt: now },
          ],
        },
        clientProfile: { create: {} },
        professionalProfile: {
          create: {
            publicSlug: p.slug,
            bio: p.bio,
            validationStatus: p.verified ? 'VERIFIED' : 'PENDING',
            isVerified: p.verified,
            // averageRating/totalReviews NO se siembran a mano: se derivan de las reseñas
            // reales que se crean más abajo (si no, la ficha muestra estrellas sin reseñas).
            baseLatitude: p.lat,
            baseLongitude: p.lng,
            serviceRadiusKm: 15,
          },
        },
      },
    });
    const prof = await prisma.professionalProfile.findUniqueOrThrow({ where: { userId: u.id } });
    // Reubica el perfil si ya existía de una corrida anterior (el upsert de arriba no toca
    // los registros existentes, así que sin esto quedaría en la ciudad vieja).
    await prisma.professionalProfile.update({
      where: { id: prof.id },
      data: { baseLatitude: p.lat, baseLongitude: p.lng },
    });
    await prisma.professionalCategory.upsert({
      where: { professionalId_categoryId: { professionalId: prof.id, categoryId: cat.id } },
      update: {},
      create: { professionalId: prof.id, categoryId: cat.id },
    });
    for (const s of p.services) {
      const exists = await prisma.professionalService.findFirst({
        where: { professionalId: prof.id, name: s.name },
      });
      if (!exists) {
        await prisma.professionalService.create({
          data: { ...s, professionalId: prof.id, categoryId: cat.id },
        });
      }
    }
    await setProAvailability(prof.id);
    await setProPhotos(prof.id, p.categorySlug);
  }
  console.log(`Seed: ${EXTRA_PROS.length} profesionales extra para el mapa`);

  // ---------------------------------------------------------------- client
  const client = await prisma.user.upsert({
    where: { email: 'client@flexwi.com' },
    update: {},
    create: {
      email: 'client@flexwi.com',
      passwordHash,
      firstName: 'Clara',
      lastName: 'Cliente',
      status: 'ACTIVE',
      activeRole: 'CLIENT',
      emailVerifiedAt: now,
      roleAssignments: { create: [{ role: 'CLIENT', status: 'APPROVED', approvedAt: now }] },
      clientProfile: { create: {} },
    },
  });
  console.log(`Seed: cliente ${client.email}`);

  // ------------------------------------------------- reseñas reales (vitrina coherente)
  // El rating no se inventa: se crean turnos COMPLETED con su reseña y recién ahí se
  // recalcula el agregado del perfil. Así la ficha pública muestra las mismas reseñas
  // que respaldan la estrella (sin esto se ve "4.9 · 52" con la lista vacía).
  const clientProfile = await prisma.clientProfile.findUniqueOrThrow({ where: { userId: client.id } });

  const REVIEW_TEXTS = [
    { rating: 5, comment: 'Impecable. Súper puntual y quedó tal cual lo que pedí.' },
    { rating: 5, comment: 'Muy buena atención, el lugar impecable. Vuelvo seguro.' },
    { rating: 4, comment: 'Muy conforme con el resultado, tardó un poco más de lo previsto.' },
    { rating: 5, comment: 'Excelente trabajo y muy buena onda. Recomendadísimo.' },
  ];

  let reviewsCreated = 0;
  for (const p of EXTRA_PROS) {
    const u = await prisma.user.findUniqueOrThrow({ where: { email: p.email } });
    const prof = await prisma.professionalProfile.findUniqueOrThrow({ where: { userId: u.id } });
    const service = await prisma.professionalService.findFirstOrThrow({
      where: { professionalId: prof.id },
    });

    const existing = await prisma.review.count({ where: { professionalId: prof.id } });
    if (existing === 0) {
      for (let i = 0; i < REVIEW_TEXTS.length; i++) {
        const daysAgo = (i + 1) * 6;
        const start = new Date(now.getTime() - daysAgo * 24 * 3600_000);
        const end = new Date(start.getTime() + service.durationMin * 60_000);
        const appt = await prisma.appointment.create({
          data: {
            clientId: clientProfile.id,
            professionalId: prof.id,
            status: 'COMPLETED',
            startDatetime: start,
            endDatetime: end,
            totalDurationMin: service.durationMin,
            totalAmount: service.price,
            qrCode: randomUUID(),
            confirmationCode: randomUUID().slice(0, 10),
            services: {
              create: {
                serviceId: service.id,
                nameSnapshot: service.name,
                durationMinSnapshot: service.durationMin,
                priceSnapshot: service.price,
                position: 0,
              },
            },
          },
        });
        await prisma.review.create({
          data: {
            appointmentId: appt.id,
            clientId: clientProfile.id,
            professionalId: prof.id,
            rating: REVIEW_TEXTS[i].rating,
            comment: REVIEW_TEXTS[i].comment,
            isPublic: true,
            createdAt: start,
          },
        });
        reviewsCreated += 1;
      }
    }

    // Agregado derivado de las reseñas que existen de verdad.
    const agg = await prisma.review.aggregate({
      where: { professionalId: prof.id },
      _avg: { rating: true },
      _count: true,
    });
    await prisma.professionalProfile.update({
      where: { id: prof.id },
      data: {
        averageRating: (agg._avg.rating ?? 0).toFixed(2),
        totalReviews: agg._count,
      },
    });
  }
  console.log(`Seed: ${reviewsCreated} reseñas reales (rating recalculado desde ellas)`);

  // ============================================================================
  // Datos del PROFESIONAL demo (pro@flexwi.com) para poder probar cada pantalla
  // con contenido: reseñas, alquileres en distintos estados, solicitudes de
  // turno entrantes, una promo y créditos de premios.
  // ============================================================================
  const proServices = await prisma.professionalService.findMany({
    where: { professionalId: professionalProfile.id },
    orderBy: { price: 'asc' },
  });
  const mainService = proServices[0];

  // --- Reseñas de Pablo (turnos COMPLETED que las respaldan) ---
  // 22 reseñas: además de dar volumen realista, cruza el umbral de elegibilidad de los
  // premios del pro (verificado + rating ≥ 4.5 + ≥ 20 reseñas), así esa pantalla no muestra
  // "sin acumular aún" al lado de un saldo de créditos.
  if ((await prisma.review.count({ where: { professionalId: professionalProfile.id } })) < 20) {
    const comments = [
      'El mejor corte que me hice. Muy prolijo y rápido.',
      'Excelente. Me explicó qué me quedaba mejor y acertó.',
      'Muy bien, aunque tuve que esperar unos minutos.',
      'Atención de primera, el lugar impecable.',
      'Ya es mi barbero fijo. Recomendado 100%.',
      'Puntual y muy prolijo con el degradé.',
      'Salí re conforme, mejor de lo que esperaba.',
      'Buen precio para la calidad del trabajo.',
      'Muy buena onda y escucha lo que le pedís.',
      'Impecable el fade. Vuelvo en dos semanas.',
      'Rápido y sin vueltas, justo lo que buscaba.',
    ];
    const proReviews = Array.from({ length: 22 }, (_, i) => ({
      // Mezcla realista: mayoría 5, algunas 4 y una 3 → promedio ~4.7.
      rating: i % 7 === 3 ? 4 : i === 9 ? 3 : 5,
      comment: comments[i % comments.length],
    }));
    for (let i = 0; i < proReviews.length; i++) {
      // Espaciadas cada ~3 días hacia atrás, sin pisar turnos ya creados.
      const start = new Date(now.getTime() - (i + 1) * 3 * 24 * 3600_000 - 3 * 3600_000);
      const appt = await prisma.appointment.create({
        data: {
          clientId: clientProfile.id,
          professionalId: professionalProfile.id,
          status: 'COMPLETED',
          startDatetime: start,
          endDatetime: new Date(start.getTime() + mainService.durationMin * 60_000),
          totalDurationMin: mainService.durationMin,
          totalAmount: mainService.price,
          qrCode: randomUUID(),
          confirmationCode: randomUUID().slice(0, 10),
          services: {
            create: {
              serviceId: mainService.id,
              nameSnapshot: mainService.name,
              durationMinSnapshot: mainService.durationMin,
              priceSnapshot: mainService.price,
              position: 0,
            },
          },
        },
      });
      await prisma.review.create({
        data: {
          appointmentId: appt.id,
          clientId: clientProfile.id,
          professionalId: professionalProfile.id,
          rating: proReviews[i].rating,
          comment: proReviews[i].comment,
          isPublic: true,
          createdAt: start,
        },
      });
    }
    const proAgg = await prisma.review.aggregate({
      where: { professionalId: professionalProfile.id },
      _avg: { rating: true },
      _count: true,
    });
    await prisma.professionalProfile.update({
      where: { id: professionalProfile.id },
      data: {
        averageRating: (proAgg._avg.rating ?? 0).toFixed(2),
        totalReviews: proAgg._count,
      },
    });
  }

  // --- Alquileres del pro en 3 estados (para probar check-in / check-out / historial) ---
  const allSpaces = await prisma.space.findMany({
    include: { venue: true },
    orderBy: { createdAt: 'asc' },
  });
  /** Busca por nombre de local + espacio: por índice se rompía al agregar/quitar locales. */
  function spaceNamed(venueName: string, spaceName: string) {
    const found = allSpaces.find((s) => s.venue.name === venueName && s.name === spaceName);
    if (!found) throw new Error(`Seed: falta el espacio "${spaceName}" en "${venueName}"`);
    return found;
  }
  const spaceA = spaceNamed('Estudio Nueva Córdoba', 'Sillón 1');
  const spaceB = spaceNamed('Güemes Beauty Studio', 'Camilla A');
  const spaceC = spaceNamed('Cerro Espacio Salud', 'Consultorio 1');

  /** Fecha a las HH:00 del día `dayOffset` (hoy = 0), saltando el domingo (locales cerrados). */
  function atHour(dayOffset: number, hour: number): Date {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    return d;
  }

  async function ensureBooking(input: {
    space: (typeof allSpaces)[number];
    start: Date;
    end: Date;
    status: 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED';
    checkInAt?: Date | null;
    checkOutAt?: Date | null;
  }) {
    // Idempotencia doble:
    //  - por SOLAPAMIENTO en estados activos: la reserva "en curso" se ancla a `ahora`, así
    //    que su hora cambia entre corridas y un match exacto no la encontraría → se crearía
    //    otra encima y la constraint EXCLUDE (bien) la rechazaría.
    //  - por hora exacta para el resto (COMPLETED/EXPIRED no entran en la EXCLUDE, así que
    //    sin esto se duplicaban en cada corrida).
    const exists = await prisma.spaceBooking.findFirst({
      where: {
        spaceId: input.space.id,
        professionalId: professionalProfile.id,
        OR: [
          {
            status: { in: ['HELD', 'CONFIRMED', 'IN_PROGRESS'] },
            startDatetime: { lt: input.end },
            endDatetime: { gt: input.start },
          },
          { startDatetime: input.start, endDatetime: input.end },
        ],
      },
    });
    if (exists) return exists;
    const hoursBooked = (input.end.getTime() - input.start.getTime()) / 3600_000;
    const pricePerHour = Number(input.space.basePriceHour);
    const actual =
      input.status === 'COMPLETED' && input.checkOutAt && input.checkInAt
        ? (input.checkOutAt.getTime() - input.checkInAt.getTime()) / 3600_000
        : null;
    return prisma.spaceBooking.create({
      data: {
        spaceId: input.space.id,
        professionalId: professionalProfile.id,
        startDatetime: input.start,
        endDatetime: input.end,
        bookedHours: hoursBooked.toFixed(2),
        actualHours: actual !== null ? actual.toFixed(2) : null,
        pricePerHour: pricePerHour.toFixed(2),
        totalAmount: (pricePerHour * (actual ?? hoursBooked)).toFixed(2),
        status: input.status,
        checkInAt: input.checkInAt ?? null,
        checkOutAt: input.checkOutAt ?? null,
        holdExpiresAt: null,
      },
    });
  }

  // En curso: arrancó hace 1 h y termina en 2 h → permite probar check-out y extender.
  const inProgressStart = new Date(now.getTime() - 60 * 60_000);
  await ensureBooking({
    space: spaceA,
    start: inProgressStart,
    end: new Date(now.getTime() + 2 * 3600_000),
    status: 'IN_PROGRESS',
    checkInAt: inProgressStart,
  });
  // Próximo: mañana 15–18 → permite probar check-in y cancelar.
  await ensureBooking({ space: spaceB, start: atHour(1, 15), end: atHour(1, 18), status: 'CONFIRMED' });
  await ensureBooking({ space: spaceC, start: atHour(3, 10), end: atHour(3, 13), status: 'CONFIRMED' });
  // Historial: la semana pasada, ya cerrado.
  const pastStart = atHour(-6, 10);
  await ensureBooking({
    space: spaceA,
    start: pastStart,
    end: new Date(pastStart.getTime() + 4 * 3600_000),
    status: 'COMPLETED',
    checkInAt: pastStart,
    checkOutAt: new Date(pastStart.getTime() + 3.5 * 3600_000),
  });

  // --- Solicitudes de turno entrantes (estado REQUESTED) para probar "proponer lugar" ---
  const pendingCount = await prisma.appointment.count({
    where: { professionalId: professionalProfile.id, status: 'REQUESTED' },
  });
  if (pendingCount === 0) {
    for (const [i, svc] of proServices.entries()) {
      const start = atHour(2, 11 + i * 2);
      await prisma.appointment.create({
        data: {
          clientId: clientProfile.id,
          professionalId: professionalProfile.id,
          status: 'REQUESTED',
          startDatetime: start,
          endDatetime: new Date(start.getTime() + svc.durationMin * 60_000),
          totalDurationMin: svc.durationMin,
          totalAmount: svc.price,
          // Ubicación de referencia del cliente: alimenta el ranking por cercanía.
          clientRefLatitude: -31.429,
          clientRefLongitude: -64.188,
          proResponseDeadline: new Date(now.getTime() + 30 * 60_000),
          qrCode: randomUUID(),
          confirmationCode: randomUUID().slice(0, 10),
          services: {
            create: {
              serviceId: svc.id,
              nameSnapshot: svc.name,
              durationMinSnapshot: svc.durationMin,
              priceSnapshot: svc.price,
              position: 0,
            },
          },
        },
      });
    }
  }

  // --- Promoción activa del pro ---
  await prisma.promotion.upsert({
    where: { promoCode: 'BIENVENIDA20' },
    update: {},
    create: {
      professionalId: professionalProfile.id,
      title: '20% off para clientes nuevos',
      promoCode: 'BIENVENIDA20',
      discountType: 'PERCENTAGE',
      discountValue: '20.00',
      startsAt: new Date(now.getTime() - 7 * 24 * 3600_000),
      endsAt: new Date(now.getTime() + 60 * 24 * 3600_000),
      maxRedemptions: 50,
    },
  });

  // --- Créditos de alquiler (premios estilo Uber) con su historial ---
  if ((await prisma.rentalCreditLedger.count({ where: { professionalId: professionalProfile.id } })) === 0) {
    let balance = 0;
    const accruals = [
      { delta: 1200, basis: 8000, daysAgo: 25 },
      { delta: 900, basis: 6000, daysAgo: 15 },
      { delta: 1500, basis: 10000, daysAgo: 5 },
    ];
    for (const a of accruals) {
      balance += a.delta;
      const created = new Date(now.getTime() - a.daysAgo * 24 * 3600_000);
      await prisma.rentalCreditLedger.create({
        data: {
          professionalId: professionalProfile.id,
          creditDelta: a.delta.toFixed(2),
          reason: 'ACCRUAL_COMMISSION',
          commissionBasis: a.basis.toFixed(2),
          balanceAfter: balance.toFixed(2),
          remainingAmount: a.delta.toFixed(2),
          expiresAt: new Date(created.getTime() + 90 * 24 * 3600_000),
          description: 'Crédito por comisión generada',
          createdAt: created,
        },
      });
    }
    await prisma.professionalProfile.update({
      where: { id: professionalProfile.id },
      data: {
        rentalCreditBalance: balance.toFixed(2),
        rewardTier: 'SILVER',
        tierEvaluatedAt: now,
        lifetimeCommissionGenerated: '24000.00',
      },
    });
  }

  console.log(
    'Seed: datos del profesional (reseñas, 4 alquileres, solicitudes entrantes, promo, créditos)',
  );

  console.log(`\nContraseña para las 4 cuentas demo: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
