import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { CreateReviewDto, ListReviewsQueryDto, ReplyReviewDto } from './dto/review.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  // ---------------------------------------------------------------- reseñas

  @Post('appointments/:appointmentId/review')
  @Roles(UserRole.CLIENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'El cliente reseña un turno completado (una por turno).' })
  create(
    @CurrentUser('userId') userId: string,
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviews.create(userId, appointmentId, dto);
  }

  @Post('reviews/:id/reply')
  @Roles(UserRole.PROFESSIONAL)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'El profesional responde una reseña de su perfil.' })
  reply(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplyReviewDto,
  ) {
    return this.reviews.reply(userId, id, dto);
  }

  @Get('me/reviews')
  @Roles(UserRole.CLIENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mis reseñas (cliente).' })
  listMine(@CurrentUser('userId') userId: string) {
    return this.reviews.listMine(userId);
  }

  @Get('professionals/:slug/reviews')
  @Public()
  @ApiOperation({ summary: 'Reseñas públicas de un profesional (con resumen de rating).' })
  listForProfessional(@Param('slug') slug: string, @Query() query: ListReviewsQueryDto) {
    return this.reviews.listPublicForProfessional(slug, query);
  }

  // -------------------------------------------------------------- favoritos

  @Get('me/favorites')
  @Roles(UserRole.CLIENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mis profesionales favoritos.' })
  listFavorites(@CurrentUser('userId') userId: string) {
    return this.reviews.listFavorites(userId);
  }

  @Post('professionals/:slug/favorites')
  @Roles(UserRole.CLIENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Agrega un profesional a favoritos (idempotente).' })
  addFavorite(@CurrentUser('userId') userId: string, @Param('slug') slug: string) {
    return this.reviews.addFavorite(userId, slug);
  }

  @Delete('professionals/:slug/favorites')
  @Roles(UserRole.CLIENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Quita un profesional de favoritos.' })
  removeFavorite(@CurrentUser('userId') userId: string, @Param('slug') slug: string) {
    return this.reviews.removeFavorite(userId, slug);
  }
}
