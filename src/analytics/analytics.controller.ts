import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';
import { AnalyticsRangeQueryDto } from './dto/analytics.dto';

@ApiTags('analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('owner')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Resumen del dueño: reservas, ingresos de alquiler y horas por venue.' })
  owner(@CurrentUser('userId') userId: string, @Query() q: AnalyticsRangeQueryDto) {
    return this.analytics.ownerOverview(userId, q);
  }

  @Get('owner/demand')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Demanda por franja (día × hora) de los venues del dueño.' })
  ownerDemand(@CurrentUser('userId') userId: string, @Query() q: AnalyticsRangeQueryDto) {
    return this.analytics.ownerDemand(userId, q);
  }

  @Get('professional')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Resumen del profesional: turnos, valor de servicio y comisión estimada.' })
  professional(@CurrentUser('userId') userId: string, @Query() q: AnalyticsRangeQueryDto) {
    return this.analytics.professionalOverview(userId, q);
  }

  @Get('admin')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Panorama de plataforma: usuarios, GMV estimado, colas, fidelidad.' })
  admin(@Query() q: AnalyticsRangeQueryDto) {
    return this.analytics.adminOverview(q);
  }
}
