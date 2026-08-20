import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateRentalDto } from './dto/booking.dto';
import { RentalService } from './rental.service';

@ApiTags('rentals')
@ApiBearerAuth()
@Controller('rentals')
export class RentalController {
  constructor(private readonly rentals: RentalService) {}

  @Post()
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Alquiler proactivo: el profesional reserva un bloque (sin cliente).' })
  create(@CurrentUser('userId') userId: string, @Body() dto: CreateRentalDto) {
    return this.rentals.createRental(userId, dto);
  }

  @Get('mine')
  @Roles(UserRole.PROFESSIONAL)
  listMine(@CurrentUser('userId') userId: string) {
    return this.rentals.listMine(userId);
  }

  @Post(':id/cancel')
  @Roles(UserRole.PROFESSIONAL)
  cancel(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.rentals.cancelMine(userId, id);
  }
}
