import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DocStatus, UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CreateOwnerProfileDto,
  OwnerRequestUploadDto,
  OwnerReviewDocumentDto,
  UpdateOwnerProfileDto,
} from './dto/owner.dto';
import { OwnersService } from './owners.service';

@ApiTags('owners')
@ApiBearerAuth()
@Controller('owners')
export class OwnersController {
  constructor(private readonly owners: OwnersService) {}

  @Post('me')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Crea mi perfil de dueño.' })
  createMine(@CurrentUser('userId') userId: string, @Body() dto: CreateOwnerProfileDto) {
    return this.owners.createMyProfile(userId, dto);
  }

  @Get('me')
  @Roles(UserRole.OWNER)
  getMine(@CurrentUser('userId') userId: string) {
    return this.owners.getMyProfile(userId);
  }

  @Patch('me')
  @Roles(UserRole.OWNER)
  updateMine(@CurrentUser('userId') userId: string, @Body() dto: UpdateOwnerProfileDto) {
    return this.owners.updateMyProfile(userId, dto);
  }

  @Post('me/documents')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Pide URL firmada para subir un documento KYC del dueño.' })
  requestUpload(@CurrentUser('userId') userId: string, @Body() dto: OwnerRequestUploadDto) {
    return this.owners.requestDocumentUpload(userId, dto);
  }

  @Get('me/documents')
  @Roles(UserRole.OWNER)
  listMyDocuments(@CurrentUser('userId') userId: string) {
    return this.owners.listMyDocuments(userId);
  }

  @Get('admin/documents')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Documentos KYC de dueños para revisión.' })
  adminListDocuments(@Query('status') status?: string) {
    const valid =
      status && (Object.values(DocStatus) as string[]).includes(status)
        ? (status as DocStatus)
        : undefined;
    return this.owners.adminListDocuments(valid);
  }

  @Post('admin/documents/:id/review')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Aprueba/rechaza un documento KYC de dueño.' })
  reviewDocument(
    @CurrentUser('userId') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OwnerReviewDocumentDto,
  ) {
    return this.owners.adminReviewDocument(adminUserId, id, dto.status);
  }
}
