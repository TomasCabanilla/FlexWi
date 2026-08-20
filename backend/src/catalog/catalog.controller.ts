import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../common/decorators/public.decorator';
import { CatalogService } from './catalog.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@ApiTags('catalog')
@Controller('categories')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Lista pública de categorías activas.' })
  list() {
    return this.catalog.listActive();
  }

  @Get(':slug')
  @Public()
  @ApiOperation({ summary: 'Categoría activa por slug.' })
  getBySlug(@Param('slug') slug: string) {
    return this.catalog.getBySlug(slug);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[admin] Crea una categoría.' })
  create(@Body() dto: CreateCategoryDto) {
    return this.catalog.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[admin] Actualiza una categoría.' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) {
    return this.catalog.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[admin] Baja lógica de una categoría.' })
  deactivate(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.deactivate(id);
  }
}
