import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ExtendRentalDto, OpenDisputeDto, ResolveDisputeDto } from './dto/metered.dto';
import { MeteredService } from './metered.service';

@ApiTags('rentals-metered')
@ApiBearerAuth()
@Controller('rentals')
export class MeteredController {
  constructor(private readonly metered: MeteredService) {}

  @Post(':id/check-in')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Check-in (lo dispara el profesional).' })
  checkIn(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.metered.checkIn(userId, id);
  }

  @Post(':id/check-out')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Check-out (lo dispara el profesional; cobra por tiempo real en el bloque).' })
  checkOut(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.metered.checkOut(userId, id);
  }

  @Post(':id/extend')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Extiende el uso con un bloque adyacente (si está libre).' })
  extend(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendRentalDto,
  ) {
    return this.metered.extend(userId, id, dto);
  }

  @Post(':id/dispute')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: '[dueño] Abre una disputa sobre el tiempo facturado.' })
  dispute(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OpenDisputeDto,
  ) {
    return this.metered.openDispute(userId, id, dto);
  }

  @Post(':id/resolve-dispute')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Resuelve la disputa (default = bloque reservado).' })
  resolveDispute(
    @CurrentUser('userId') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveDisputeDto,
  ) {
    return this.metered.resolveDispute(adminUserId, id, dto);
  }
}
