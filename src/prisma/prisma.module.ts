import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Módulo global: cualquier repository puede inyectar PrismaService sin reimportar.
 * El acceso a datos vive en repositories que envuelven a Prisma (CLAUDE.md §3).
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
