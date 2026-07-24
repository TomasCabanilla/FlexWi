import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { OAuthCallbackQueryDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';

/**
 * Onboarding OAuth de vendedores (profesionales y dueños) + estado de la cuenta de cobro.
 * El callback es público: MP redirige el navegador con ?code&state; el `state` firmado (HMAC)
 * es la protección CSRF y ata el code al usuario que inició el flujo.
 */
@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('oauth/link')
  @Roles(UserRole.PROFESSIONAL, UserRole.OWNER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Genera el link OAuth para conectar la cuenta de Mercado Pago del vendedor.' })
  link(@CurrentUser('userId') userId: string) {
    return this.payments.createOnboardingLink(userId);
  }

  @Get('oauth/callback')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Callback OAuth de MP (redirección del navegador con code + state).' })
  callback(@Query() q: OAuthCallbackQueryDto) {
    return this.payments.handleOAuthCallback(q.code, q.state);
  }

  @Get('me/seller-account')
  @Roles(UserRole.PROFESSIONAL, UserRole.OWNER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Estado de la cuenta de cobro del vendedor (sin exponer tokens).' })
  status(@CurrentUser('userId') userId: string) {
    return this.payments.sellerAccountStatus(userId);
  }
}
