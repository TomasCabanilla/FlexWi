import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DocStatus, UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import {
  AvailableSlotsQueryDto,
  CreateProfessionalProfileDto,
  CreateServiceDto,
  DiscoverProfessionalsQueryDto,
  RequestUploadDto,
  ReviewDocumentDto,
  SetProAvailabilityDto,
  SetValidationDto,
  UpdateProfessionalProfileDto,
  UpdateServiceDto,
} from './dto/professional.dto';
import { ProfessionalsService } from './professionals.service';

@ApiTags('professionals')
@Controller('professionals')
export class ProfessionalsController {
  constructor(private readonly professionals: ProfessionalsService) {}

  // ---- perfil propio (rol PROFESSIONAL aprobado) ----

  @Post('me')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Crea mi perfil profesional.' })
  createMine(@CurrentUser('userId') userId: string, @Body() dto: CreateProfessionalProfileDto) {
    return this.professionals.createMyProfile(userId, dto);
  }

  @Get('me')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  getMine(@CurrentUser('userId') userId: string) {
    return this.professionals.getMyProfile(userId);
  }

  @Patch('me')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  updateMine(@CurrentUser('userId') userId: string, @Body() dto: UpdateProfessionalProfileDto) {
    return this.professionals.updateMyProfile(userId, dto);
  }

  // ---- horario de atención ----

  @Get('me/availability')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Horario semanal de atención del profesional.' })
  getMyAvailability(@CurrentUser('userId') userId: string) {
    return this.professionals.getMyAvailability(userId);
  }

  @Put('me/availability')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reemplaza el horario semanal completo.' })
  setMyAvailability(@CurrentUser('userId') userId: string, @Body() dto: SetProAvailabilityDto) {
    return this.professionals.setMyAvailability(userId, dto);
  }

  // ---- servicios ----

  @Post('me/services')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  addService(@CurrentUser('userId') userId: string, @Body() dto: CreateServiceDto) {
    return this.professionals.addService(userId, dto);
  }

  @Get('me/services')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  listMyServices(@CurrentUser('userId') userId: string) {
    return this.professionals.listMyServices(userId);
  }

  @Patch('me/services/:id')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  updateService(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.professionals.updateService(userId, id, dto);
  }

  @Delete('me/services/:id')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @HttpCode(204)
  async removeService(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.professionals.removeService(userId, id);
  }

  // ---- categorías ----

  @Put('me/categories/:categoryId')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  linkCategory(
    @CurrentUser('userId') userId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.professionals.linkCategory(userId, categoryId);
  }

  @Delete('me/categories/:categoryId')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @HttpCode(204)
  async unlinkCategory(
    @CurrentUser('userId') userId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ): Promise<void> {
    await this.professionals.unlinkCategory(userId, categoryId);
  }

  // ---- KYC ----

  @Post('me/documents')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Pide URL firmada para subir un documento KYC.' })
  requestUpload(@CurrentUser('userId') userId: string, @Body() dto: RequestUploadDto) {
    return this.professionals.requestDocumentUpload(userId, dto);
  }

  @Get('me/documents')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mis documentos KYC (con URL firmada de descarga).' })
  listMyDocuments(@CurrentUser('userId') userId: string) {
    return this.professionals.listMyDocuments(userId);
  }

  // ---- admin (revisión KYC) ----

  @Get('admin/documents')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[admin] Lista documentos KYC para revisión.' })
  adminListDocuments(@Query('status') status?: string) {
    const valid =
      status && (Object.values(DocStatus) as string[]).includes(status)
        ? (status as DocStatus)
        : undefined;
    return this.professionals.adminListDocuments(valid);
  }

  @Post('admin/documents/:id/review')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[admin] Aprueba/rechaza un documento KYC.' })
  reviewDocument(
    @CurrentUser('userId') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewDocumentDto,
  ) {
    return this.professionals.adminReviewDocument(adminUserId, id, dto.status);
  }

  @Post('admin/:profileId/validation')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[admin] Setea el estado de validación del profesional.' })
  setValidation(
    @CurrentUser('userId') adminUserId: string,
    @Param('profileId', ParseUUIDPipe) profileId: string,
    @Body() dto: SetValidationDto,
  ) {
    return this.professionals.adminSetValidation(adminUserId, profileId, dto.status);
  }

  // ---- público (declarar AL FINAL: ':slug' no debe capturar me/admin/discover) ----

  @Get('discover')
  @Public()
  @ApiOperation({
    summary: 'Profesionales cercanos para el mapa/lista del cliente (orden por distancia).',
  })
  discover(@Query() query: DiscoverProfessionalsQueryDto) {
    return this.professionals.discover(query);
  }

  @Get(':slug')
  @Public()
  @ApiOperation({ summary: 'Perfil público del profesional por slug.' })
  getPublic(@Param('slug') slug: string) {
    return this.professionals.getPublicBySlug(slug);
  }

  @Get(':slug/services')
  @Public()
  @ApiOperation({ summary: 'Servicios públicos del profesional.' })
  getPublicServices(@Param('slug') slug: string) {
    return this.professionals.listPublicServices(slug);
  }

  @Get(':slug/slots')
  @Public()
  @ApiOperation({
    summary: 'Horarios libres de un día para reservar turno.',
    description:
      'Cruza el horario de atención del profesional con los turnos ya tomados. Es lo que ' +
      'alimenta el selector del cliente: sólo devuelve inicios donde el servicio entra completo.',
  })
  getAvailableSlots(@Param('slug') slug: string, @Query() query: AvailableSlotsQueryDto) {
    return this.professionals.availableSlots(slug, query.date, query.durationMin);
  }
}
