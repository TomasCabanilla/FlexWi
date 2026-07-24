import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateRewardDto, UpdateRewardDto } from './dto/gamification.dto';
import { GamificationService } from './gamification.service';
import { WheelService } from './wheel.service';

@ApiTags('gamification')
@ApiBearerAuth()
@Controller('gamification')
export class GamificationController {
  constructor(
    private readonly gamification: GamificationService,
    private readonly wheel: WheelService,
  ) {}

  // ---------------------------------------------------------------- cliente

  @Get('me')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Resumen de fidelidad: puntos, nivel, giros y progreso.' })
  me(@CurrentUser('userId') userId: string) {
    return this.gamification.summary(userId);
  }

  @Get('me/history')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Historial de movimientos de puntos (ledger).' })
  history(@CurrentUser('userId') userId: string) {
    return this.gamification.history(userId);
  }

  @Get('rewards')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Catálogo de recompensas activas.' })
  rewards() {
    return this.gamification.listRewards();
  }

  @Post('rewards/:id/redeem')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Canjea una recompensa gastando puntos (reserva con vencimiento).' })
  redeem(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.gamification.redeem(userId, id);
  }

  @Get('me/redemptions')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Mis recompensas canjeadas.' })
  myRedemptions(@CurrentUser('userId') userId: string) {
    return this.gamification.myRedemptions(userId);
  }

  @Post('wheel/spin')
  @Roles(UserRole.CLIENT)
  @ApiOperation({ summary: 'Gira la ruleta (deshabilitada por default; feature flag).' })
  spin(@CurrentUser('userId') userId: string) {
    return this.wheel.spin(userId);
  }

  // ------------------------------------------------------------------ admin

  @Get('admin/rewards')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Lista todas las recompensas (incl. inactivas).' })
  adminRewards() {
    return this.gamification.listAllRewards();
  }

  @Post('admin/rewards')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Crea una recompensa.' })
  createReward(@Body() dto: CreateRewardDto) {
    return this.gamification.createReward(dto);
  }

  @Patch('admin/rewards/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Edita una recompensa.' })
  updateReward(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRewardDto) {
    return this.gamification.updateReward(id, dto);
  }

  @Delete('admin/rewards/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Baja lógica de una recompensa.' })
  deactivateReward(@Param('id', ParseUUIDPipe) id: string) {
    return this.gamification.deactivateReward(id);
  }

  @Get('admin/liability')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Pasivo estimado de puntos (con breakage).' })
  liability() {
    return this.gamification.liabilityReport();
  }
}
