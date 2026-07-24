import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { DocStatus, DocType, ProfValidationStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const ALLOWED_DOC_CONTENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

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
