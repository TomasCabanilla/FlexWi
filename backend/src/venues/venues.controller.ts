import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CreateSpaceDto,
  CreateVenueDto,
  CreateVenueFullDto,
  SetVenueStatusDto,
  UpdateVenueDto,
} from './dto/venue.dto';
import { VenuesService } from './venues.service';

@ApiTags('venues')
@ApiBearerAuth()
@Controller('venues')
export class VenuesController {
  constructor(private readonly venues: VenuesService) {}

  @Post()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Crea un venue (queda ACTIVE).' })
  create(@CurrentUser('userId') userId: string, @Body() dto: CreateVenueDto) {
    return this.venues.createVenue(userId, dto);
  }

  @Post('full')
  @Roles(UserRole.OWNER)
  @ApiOperation({
    summary: 'Alta completa: local + espacios + fotos + características + rubros + horarios.',
    description:
      'Todo en una transacción. Pensado para el alta guiada del dueño: evita dejar un local ' +
      'publicado pero inalquilable si falla un paso intermedio.',
  })
  createFull(@CurrentUser('userId') userId: string, @Body() dto: CreateVenueFullDto) {
    return this.venues.createVenueFull(userId, dto);
  }

  @Get()
  @Roles(UserRole.OWNER)
  listMine(@CurrentUser('userId') userId: string) {
    return this.venues.listMyVenues(userId);
  }

  @Get(':venueId')
  @Roles(UserRole.OWNER)
  getMine(@CurrentUser('userId') userId: string, @Param('venueId', ParseUUIDPipe) venueId: string) {
    return this.venues.getMyVenue(userId, venueId);
  }

  @Patch(':venueId')
  @Roles(UserRole.OWNER)
  update(
    @CurrentUser('userId') userId: string,
    @Param('venueId', ParseUUIDPipe) venueId: string,
    @Body() dto: UpdateVenueDto,
  ) {
    return this.venues.updateVenue(userId, venueId, dto);
  }

  @Patch(':venueId/status')
  @Roles(UserRole.OWNER)
  setStatus(
    @CurrentUser('userId') userId: string,
    @Param('venueId', ParseUUIDPipe) venueId: string,
    @Body() dto: SetVenueStatusDto,
  ) {
    return this.venues.setVenueStatus(userId, venueId, dto.status);
  }

  @Post(':venueId/spaces')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Crea un espacio dentro de un venue.' })
  createSpace(
    @CurrentUser('userId') userId: string,
    @Param('venueId', ParseUUIDPipe) venueId: string,
    @Body() dto: CreateSpaceDto,
  ) {
    return this.venues.createSpace(userId, venueId, dto);
  }

  @Get(':venueId/spaces')
  @Roles(UserRole.OWNER)
  listSpaces(
    @CurrentUser('userId') userId: string,
    @Param('venueId', ParseUUIDPipe) venueId: string,
  ) {
    return this.venues.listSpaces(userId, venueId);
  }

  @Get(':venueId/bookings')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Reservas de los espacios de este venue (para ver ocupación y abrir disputas).' })
  listBookings(
    @CurrentUser('userId') userId: string,
    @Param('venueId', ParseUUIDPipe) venueId: string,
  ) {
    return this.venues.listBookings(userId, venueId);
  }
}
