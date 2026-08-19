import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AppointmentService } from './appointment.service';
import {
  CancelAppointmentDto,
  ProposeLocationDto,
  RequestAppointmentDto,
  RespondProposalDto,
} from './dto/booking.dto';
import { MeteredService } from './metered.service';

@ApiTags('appointments')
@ApiBearerAuth()
@Controller('appointments')
export class AppointmentController {
  constructor(
    private readonly appointments: AppointmentService,
    private readonly metered: MeteredService,
  ) {}

  @Post()
  @Roles(UserRole.CLIENT)
  @ApiOperation({
    summary: 'El cliente pide un turno (profesional + servicios + horario + ubicación).',
  })
  request(@CurrentUser('userId') userId: string, @Body() dto: RequestAppointmentDto) {
    return this.appointments.requestAppointment(userId, dto);
  }

  @Get('mine')
  @Roles(UserRole.CLIENT)
  listMine(@CurrentUser('userId') userId: string) {
    return this.appointments.listMineAsClient(userId);
  }

  @Get('incoming')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Solicitudes de turno entrantes del profesional.' })
  incoming(@CurrentUser('userId') userId: string) {
    return this.appointments.listIncomingAsPro(userId);
  }

  @Get(':id/available-venues')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Venues con espacio libre, rankeados por cercanía al cliente.' })
  availableVenues(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.availableVenues(userId, id);
  }

  @Post(':id/propose')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({
    summary: 'El profesional propone un local/espacio (crea hold o reusa su bloque).',
  })
  propose(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeLocationDto,
  ) {
    return this.appointments.proposeLocation(userId, id, dto);
  }

  @Post(':id/respond')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'El cliente acepta o rechaza el local propuesto.' })
  respond(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondProposalDto,
  ) {
    return this.appointments.respond(userId, id, dto);
  }

  @Post(':id/no-show')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({
    summary:
      'El profesional marca que el cliente no se presentó (tras la gracia; requiere check-in). ' +
      '1ª falta perdonada; luego penalidad = 50% del servicio acotado entre 2× y 4× el alquiler.',
  })
  noShow(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.metered.markClientNoShow(userId, id);
  }

  @Post(':id/cancel')
  @Roles(UserRole.CLIENT, UserRole.PROFESSIONAL)
  @ApiOperation({
    summary:
      'Cancela el turno (lo puede hacer el cliente o el profesional). Libera el hold del ' +
      'espacio si el bloque era negociado.',
  })
  cancel(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAppointmentDto,
  ) {
    return this.appointments.cancelAppointment(userId, id, dto.reason);
  }

  @Post(':id/arrived')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'El cliente avisa que llegó al local. Le notifica al profesional.' })
  arrived(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.markArrived(userId, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del turno (cliente o profesional dueños).' })
  getOne(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.getOne(userId, id);
  }
}
