import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { SpaceStatus, SpaceType, VenueStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

/** Cuántas fotos puede tener un espacio (regla de producto: hasta 3). */
export const MAX_SPACE_PHOTOS = 3;

export class AddSpacePhotoDto {
  @ApiProperty({ example: 'https://images.unsplash.com/photo-...' })
  @IsString()
  @MaxLength(600)
  // Solo http/https: evita `javascript:`/`data:` en un campo que después se renderiza en <img>.
  @Matches(/^https?:\/\/.+/i, { message: 'La URL debe empezar con http:// o https://' })
  url!: string;

  @ApiPropertyOptional({ description: 'Marca esta foto como la principal del espacio' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class CreateVenueDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ description: 'Texto libre que ve el profesional al elegir dónde alquilar' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  address!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(80)
  city!: string;

  @ApiPropertyOptional({ default: 'America/Argentina/Buenos_Aires' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  timezone?: string;

  @ApiProperty()
  @IsLatitude()
  lat!: number;

  @ApiProperty()
  @IsLongitude()
  lng!: number;
}

export class UpdateVenueDto extends PartialType(CreateVenueDto) {}

export class SetVenueStatusDto {
  @ApiProperty({ enum: [VenueStatus.ACTIVE, VenueStatus.INACTIVE] })
  @IsEnum(VenueStatus)
  status!: VenueStatus;
}

export class CreateSpaceDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: SpaceType })
  @IsEnum(SpaceType)
  spaceType!: SpaceType;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @ApiProperty({ example: '1500.00' })
  @Matches(MONEY, { message: 'basePriceHour inválido' })
  basePriceHour!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoApprove?: boolean;
}

/** Cuántas características libres admite un espacio (evita listas infinitas). */
export const MAX_SPACE_AMENITIES = 12;

export class UpdateSpaceDto extends PartialType(CreateSpaceDto) {
  @ApiPropertyOptional({ enum: SpaceStatus })
  @IsOptional()
  @IsEnum(SpaceStatus)
  status?: SpaceStatus;

  // Semántica de reemplazo: si viene el array, pisa la lista entera. Así el editor del
  // dueño manda el estado final y no tiene que hacer diffs de alta/baja uno por uno.
  @ApiPropertyOptional({ type: [String], description: 'Reemplaza todas las características' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SPACE_AMENITIES)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  amenities?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Reemplaza todos los rubros habilitados' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  categoryIds?: string[];
}

export class WeeklySlotDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0=domingo … 6=sábado' })
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @ApiProperty({ example: '09:00' })
  @Matches(HHMM, { message: 'openTime debe ser HH:mm' })
  openTime!: string;

  @ApiProperty({ example: '18:00' })
  @Matches(HHMM, { message: 'closeTime debe ser HH:mm' })
  closeTime!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ default: 1.0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99)
  priceMultiplier?: number;
}

export class SetWeeklyAvailabilityDto {
  @ApiProperty({ type: [WeeklySlotDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => WeeklySlotDto)
  slots!: WeeklySlotDto[];
}

/**
 * Alta completa de un local en una sola llamada.
 *
 * Existe porque cargar un local con el API granular obligaba al dueño a encadenar
 * `POST /venues` → `POST /venues/:id/spaces` → `PUT /spaces/:id/availability` →
 * `POST /spaces/:id/photos` (una por foto), saliendo y volviendo a entrar a la pantalla.
 * Acá llega todo junto y se escribe en una transacción: o queda el local completo, o no
 * queda nada a medio cargar.
 */
export class CreateSpaceFullDto extends CreateSpaceDto {
  @ApiPropertyOptional({ type: [String], maxItems: MAX_SPACE_PHOTOS })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SPACE_PHOTOS)
  @IsString({ each: true })
  @MaxLength(600, { each: true })
  @Matches(/^https?:\/\/.+/i, { each: true, message: 'Las fotos deben empezar con http:// o https://' })
  photos?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: MAX_SPACE_AMENITIES })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SPACE_AMENITIES)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  amenities?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Rubros habilitados (vacío = cualquiera)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  categoryIds?: string[];

  @ApiPropertyOptional({ type: [WeeklySlotDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => WeeklySlotDto)
  availability?: WeeklySlotDto[];
}

export class CreateVenueFullDto extends CreateVenueDto {
  @ApiProperty({ type: [CreateSpaceFullDto], description: 'Al menos un espacio' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Cargá al menos un espacio para alquilar' })
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateSpaceFullDto)
  spaces!: CreateSpaceFullDto[];
}

export class AddExceptionDto {
  @ApiProperty({ example: '2026-12-25' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'exceptionDate debe ser YYYY-MM-DD' })
  exceptionDate!: string;

  @ApiProperty()
  @IsBoolean()
  isAvailable!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
