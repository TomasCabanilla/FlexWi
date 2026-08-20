import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CreatePromotionDto,
  CreateRentalPromoDto,
  UpdatePromotionDto,
  UpdateRentalPromoDto,
} from './dto/promotions.dto';
import { PromotionsService } from './promotions.service';

@ApiTags('promotions')
@ApiBearerAuth()
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  // ---- Promo de servicio del profesional (pro-funded) ----

  @Post()
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Crear promo de servicio (el pro la absorbe; baja el precio del cliente).' })
  create(@CurrentUser('userId') userId: string, @Body() dto: CreatePromotionDto) {
    return this.promotions.createPromotion(userId, dto);
  }

  @Get('mine')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Mis promos de servicio.' })
  listMine(@CurrentUser('userId') userId: string) {
    return this.promotions.listMine(userId);
  }

  @Patch(':id')
  @Roles(UserRole.PROFESSIONAL)
  update(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePromotionDto,
  ) {
    return this.promotions.updatePromotion(userId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.PROFESSIONAL)
  remove(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.promotions.removePromotion(userId, id);
  }

  @Get('preview')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Previsualiza el descuento de un código de promo para MI turno.' })
  async preview(
    @CurrentUser('userId') userId: string,
    @Query('code') code: string,
    @Query('appointmentId', ParseUUIDPipe) appointmentId: string,
  ) {
    const r = code ? await this.promotions.previewProPromo(userId, code, appointmentId) : null;
    return r
      ? { valid: true, title: r.title, discount: r.discount.toFixed(2) }
      : { valid: false, discount: '0.00' };
  }

  // ---- Promo de alquiler del dueño (owner-funded) ----

  @Post('rental')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Crear promo de alquiler (el dueño la absorbe; baja lo que paga el pro).' })
  createRental(@CurrentUser('userId') userId: string, @Body() dto: CreateRentalPromoDto) {
    return this.promotions.createRentalPromo(userId, dto);
  }

  @Get('rental/mine')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Mis promos de alquiler.' })
  listMineRental(@CurrentUser('userId') userId: string) {
    return this.promotions.listMineRental(userId);
  }

  @Patch('rental/:id')
  @Roles(UserRole.OWNER)
  updateRental(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRentalPromoDto,
  ) {
    return this.promotions.updateRentalPromo(userId, id, dto);
  }

  @Delete('rental/:id')
  @Roles(UserRole.OWNER)
  removeRental(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.promotions.removeRentalPromo(userId, id);
  }

  @Get('rental/preview')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Previsualiza la mejor promo de alquiler para MI bloque.' })
  async previewRental(
    @CurrentUser('userId') userId: string,
    @Query('spaceBookingId', ParseUUIDPipe) spaceBookingId: string,
  ) {
    const r = await this.promotions.previewRentalPromo(userId, spaceBookingId);
    return r ? { valid: true, discount: r.discount.toFixed(2) } : { valid: false, discount: '0.00' };
  }
}
