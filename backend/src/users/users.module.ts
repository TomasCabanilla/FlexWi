import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/** Paso 1 — Users. Gestión de cuenta + solicitud/aprobación de roles. */
@Module({
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
