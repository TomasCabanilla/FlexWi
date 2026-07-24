import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/** Seed mínimo de catálogo. Ampliar por módulo a medida que se construyen. */
async function main(): Promise<void> {
  const categories = [
    { name: 'Peluquería', slug: 'peluqueria' },
    { name: 'Barbería', slug: 'barberia' },
    { name: 'Manicura', slug: 'manicura' },
    { name: 'Estética', slug: 'estetica' },
  ];

  for (const c of categories) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: {},
      create: c,
    });
  }
  console.log(`Seed: ${categories.length} categorías`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
