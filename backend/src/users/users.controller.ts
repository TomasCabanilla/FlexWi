import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  RejectRoleDto,
  RequestRoleDto,
  SetActiveRoleDto,
  UpdateClientProfileDto,
} from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Perfil del usuario autenticado + sus roles.' })
  getMe(@CurrentUser('userId') userId: string) {
    return this.users.getMe(userId);
  }

  @Post('me/roles')
  @ApiOperation({ summary: 'Solicita un rol (PROFESSIONAL/OWNER) → pendiente de aprobación.' })
  requestRole(@CurrentUser('userId') userId: string, @Body() dto: RequestRoleDto) {
    return this.users.requestRole(userId, dto.role);
  }

  @Post('me/active-role')
  @ApiOperation({ summary: 'Cambia el rol activo entre los roles aprobados.' })
  setActiveRole(@CurrentUser('userId') userId: string, @Body() dto: SetActiveRoleDto) {
    return this.users.setActiveRole(userId, dto.role);
  }

  @Patch('me/client-profile')
  @ApiOperation({ summary: 'Actualiza el perfil de cliente (fecha de nac., ubicación ref).' })
  updateClientProfile(@CurrentUser('userId') userId: string, @Body() dto: UpdateClientProfileDto) {
    return this.users.updateClientProfile(userId, dto);
  }

  @Get('pro-only')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({
    summary: 'Recurso de ejemplo gateado por rol PROFESSIONAL (demo de autorización).',
  })
  proOnly(@CurrentUser('userId') userId: string) {
    return { ok: true, userId, area: 'professional' };
  }

  // -------- admin --------

  @Post('role-assignments/:id/approve')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Aprueba una solicitud de rol.' })
  approveRole(@CurrentUser('userId') adminUserId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.approveRole(adminUserId, id);
  }

  @Post('role-assignments/:id/reject')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Rechaza una solicitud de rol.' })
  rejectRole(
    @CurrentUser('userId') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectRoleDto,
  ) {
    return this.users.rejectRole(adminUserId, id, dto.reason);
  }
}
