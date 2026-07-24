import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AdminService } from './admin.service';
import { AuditLogQueryDto, ListUsersQueryDto, SuspendUserDto } from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  // -------------------------------------------------------------- usuarios

  @Get('users')
  @ApiOperation({ summary: '[admin] Lista usuarios (búsqueda + filtros + paginación).' })
  listUsers(@Query() q: ListUsersQueryDto) {
    return this.admin.listUsers(q);
  }

  @Get('users/:id')
  @ApiOperation({ summary: '[admin] Detalle de un usuario (sin passwordHash ni dni).' })
  getUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.getUser(id);
  }

  @Post('users/:id/suspend')
  @ApiOperation({ summary: '[admin] Suspende una cuenta (mata sus sesiones).' })
  suspend(
    @CurrentUser('userId') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendUserDto,
  ) {
    return this.admin.suspendUser(adminUserId, id, dto.reason);
  }

  @Post('users/:id/reactivate')
  @ApiOperation({ summary: '[admin] Reactiva una cuenta suspendida.' })
  reactivate(
    @CurrentUser('userId') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.admin.reactivateUser(adminUserId, id);
  }

  // ------------------------------------------------------------- auditoría

  @Get('audit-log')
  @ApiOperation({ summary: '[admin] Búsqueda en el AuditLog (filtros + paginación).' })
  auditLog(@Query() q: AuditLogQueryDto) {
    return this.admin.listAuditLog(q);
  }

  // -------------------------------------------------------------- disputas

  @Get('disputes')
  @ApiOperation({ summary: '[admin] Disputas de alquiler abiertas (para triage).' })
  disputes() {
    return this.admin.listOpenDisputes();
  }
}
