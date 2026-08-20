import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AvailabilityService } from './availability.service';
import { FindAvailabilityQueryDto } from './dto/availability.query.dto';

@ApiTags('availability')
@ApiBearerAuth()
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get('spaces')
  @ApiOperation({
    summary: 'Espacios realmente libres para un horario (cruza disponibilidad + reservas).',
  })
  findSpaces(@Query() query: FindAvailabilityQueryDto) {
    return this.availability.findAvailableSpaces({
      start: new Date(query.start),
      end: new Date(query.end),
      venueId: query.venueId,
      city: query.city,
      lat: query.lat,
      lng: query.lng,
      radiusKm: query.radiusKm,
      categoryId: query.categoryId,
    });
  }
}
