import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AddExceptionDto,
  AddSpacePhotoDto,
  SetWeeklyAvailabilityDto,
  UpdateSpaceDto,
} from '../venues/dto/venue.dto';
import { VenuesService } from '../venues/venues.service';

@ApiTags('spaces')
@ApiBearerAuth()
@Controller('spaces')
export class SpacesController {
  constructor(private readonly venues: VenuesService) {}

  @Patch(':spaceId')
  @Roles(UserRole.OWNER)
  update(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
    @Body() dto: UpdateSpaceDto,
  ) {
    return this.venues.updateSpace(userId, spaceId, dto);
  }

  @Put(':spaceId/availability')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Reemplaza la disponibilidad semanal del espacio.' })
  setAvailability(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
    @Body() dto: SetWeeklyAvailabilityDto,
  ) {
    return this.venues.setWeeklyAvailability(userId, spaceId, dto);
  }

  @Get(':spaceId/availability')
  @Roles(UserRole.OWNER)
  getAvailability(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
  ) {
    return this.venues.getSpaceAvailability(userId, spaceId);
  }

  @Post(':spaceId/exceptions')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Agrega una excepción de disponibilidad (fecha puntual).' })
  addException(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
    @Body() dto: AddExceptionDto,
  ) {
    return this.venues.addException(userId, spaceId, dto);
  }

  // ------------------------------------------------------------------ fotos

  @Get(':spaceId/photos')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Fotos del espacio (dueño).' })
  listPhotos(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
  ) {
    return this.venues.listSpacePhotos(userId, spaceId);
  }

  @Post(':spaceId/photos')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Agrega una foto al espacio (hasta 3).' })
  addPhoto(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
    @Body() dto: AddSpacePhotoDto,
  ) {
    return this.venues.addSpacePhoto(userId, spaceId, dto);
  }

  @Delete(':spaceId/photos/:photoId')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Elimina una foto del espacio.' })
  removePhoto(
    @CurrentUser('userId') userId: string,
    @Param('spaceId', ParseUUIDPipe) spaceId: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.venues.removeSpacePhoto(userId, spaceId, photoId);
  }
}
