import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  ListNotificationsQueryDto,
  RegisterDeviceDto,
  UnregisterDeviceDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

/**
 * Feed in-app + gestión de dispositivos (Paso 7). Todo gateado por JWT (guard global);
 * cada endpoint opera SOLO sobre las notificaciones/dispositivos del usuario autenticado.
 */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista mis notificaciones (paginadas, con filtro de no leídas).' })
  list(@CurrentUser('userId') userId: string, @Query() query: ListNotificationsQueryDto) {
    return this.notifications.list(userId, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Cantidad de notificaciones sin leer.' })
  async unreadCount(@CurrentUser('userId') userId: string) {
    return { count: await this.notifications.unreadCount(userId) };
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Marca todas mis notificaciones como leídas.' })
  markAllRead(@CurrentUser('userId') userId: string) {
    return this.notifications.markAllRead(userId);
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Marca una notificación como leída.' })
  markRead(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(userId, id);
  }

  // -------------------------------------------------------- device tokens

  @Get('devices')
  @ApiOperation({ summary: 'Lista mis dispositivos registrados (sin exponer el token).' })
  listDevices(@CurrentUser('userId') userId: string) {
    return this.notifications.listDevices(userId);
  }

  @Post('devices')
  @ApiOperation({ summary: 'Registra (o re-asigna) un token FCM al usuario actual.' })
  registerDevice(@CurrentUser('userId') userId: string, @Body() dto: RegisterDeviceDto) {
    return this.notifications.registerDevice(userId, dto.deviceToken, dto.platform);
  }

  @Delete('devices')
  @ApiOperation({ summary: 'Da de baja un token FCM (logout del dispositivo).' })
  unregisterDevice(@CurrentUser('userId') userId: string, @Body() dto: UnregisterDeviceDto) {
    return this.notifications.unregisterDevice(userId, dto.deviceToken);
  }
}
