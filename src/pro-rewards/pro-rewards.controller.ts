import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ProRewardsService } from './pro-rewards.service';

@ApiTags('pro-rewards')
@ApiBearerAuth()
@Controller('pro-rewards')
export class ProRewardsController {
  constructor(private readonly rewards: ProRewardsService) {}

  @Get('me')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Nivel, créditos de alquiler y progreso al próximo nivel (estilo Uber).' })
  me(@CurrentUser('userId') userId: string) {
    return this.rewards.summary(userId);
  }

  @Get('me/ledger')
  @Roles(UserRole.PROFESSIONAL)
  @ApiOperation({ summary: 'Historial de créditos de alquiler.' })
  ledger(@CurrentUser('userId') userId: string) {
    return this.rewards.ledger(userId);
  }
}
