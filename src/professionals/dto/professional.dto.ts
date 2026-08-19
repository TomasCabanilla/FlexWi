import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { DocStatus, DocType, ProfValidationStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const ALLOWED_DOC_CONTENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

/** Búsqueda pública de profesionales cercanos (para el mapa del cliente). */
export class DiscoverProfessionalsQueryDto {
  @ApiPropertyOptional({ description: 'Ubicación del cliente; con lng habilita el orden por cercanía' })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({ default: 25, description: 'Radio de búsqueda en km' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(200)
  radiusKm?: number;

  @ApiPropertyOptional({ description: 'Filtrar por rubro' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Texto libre: nombre del profesional o de un servicio' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateProfessionalProfileDto {
  @ApiPropertyOptional({ description: 'Nombre público; base del slug si no se da slug' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'slug inválido (a-z, 0-9, guiones)' })
  @MaxLength(60)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  bio?: string;

  @ApiPropertyOptional({ description: 'Base del profesional (privada, no se expone públicamente)' })
  @IsOptional()
  @IsLatitude()
  baseLatitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  baseLongitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  serviceRadiusKm?: number;
}

export class UpdateProfessionalProfileDto extends PartialType(CreateProfessionalProfileDto) {}

export class CreateServiceDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ description: 'Duración en minutos' })
  @IsInt()
  @Min(1)
  @Max(600)
  durationMin!: number;

  @ApiProperty({ description: 'Precio (string money, 2 decimales)', example: '5000.00' })
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: 'precio inválido (hasta 8 enteros y 2 decimales)' })
  price!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPopular?: boolean;
}

export class UpdateServiceDto extends PartialType(CreateServiceDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ProAvailabilitySlotDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0=domingo … 6=sábado' })
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @ApiProperty({ example: '09:00' })
  @Matches(HHMM_RE, { message: 'startTime debe ser HH:mm' })
  startTime!: string;

  @ApiProperty({ example: '18:00' })
  @Matches(HHMM_RE, { message: 'endTime debe ser HH:mm' })
  endTime!: string;
}

/**
 * Horario de atención del profesional. Reemplazo total: llega la semana entera.
 *
 * Sin esto el cliente podía pedir turno a cualquier hora (incluida la madrugada), porque
 * `requestAppointment` solo validaba que la fecha fuera futura.
 */
export class SetProAvailabilityDto {
  @ApiProperty({ type: [ProAvailabilitySlotDto] })
  @IsArray()
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => ProAvailabilitySlotDto)
  slots!: ProAvailabilitySlotDto[];
}

export class AvailableSlotsQueryDto {
  @ApiProperty({ example: '2026-08-15', description: 'Día a consultar (YYYY-MM-DD)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date debe ser YYYY-MM-DD' })
  date!: string;

  @ApiProperty({ description: 'Duración total de los servicios elegidos, en minutos' })
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(600)
  durationMin!: number;
}

export class RequestUploadDto {
  @ApiProperty({ enum: DocType })
  @IsEnum(DocType)
  documentType!: DocType;

  @ApiProperty({ enum: ALLOWED_DOC_CONTENT_TYPES })
  @IsIn(ALLOWED_DOC_CONTENT_TYPES as unknown as string[])
  contentType!: string;
}

export class ReviewDocumentDto {
  @ApiProperty({ enum: [DocStatus.APPROVED, DocStatus.REJECTED] })
  @IsIn([DocStatus.APPROVED, DocStatus.REJECTED])
  status!: DocStatus;
}

export class SetValidationDto {
  @ApiProperty({ enum: ProfValidationStatus })
  @IsEnum(ProfValidationStatus)
  status!: ProfValidationStatus;
}
