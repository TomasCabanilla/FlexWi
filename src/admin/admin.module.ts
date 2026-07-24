import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

/**
 * Paso 8 — Admin. Panel transversal: gestión de usuarios (suspender/reactivar con kill de sesión),
 * búsqueda de AuditLog y triage de disputas. Las aprobaciones de rol/KYC, rewards y la resolución
 * de disputas viven en sus módulos (users/professionals/venues/gamification/booking).
 */
@Module({
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
