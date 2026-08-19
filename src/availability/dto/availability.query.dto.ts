import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class FindAvailabilityQueryDto {
  @ApiProperty({ example: '2026-07-01T13:00:00.000Z', description: 'Inicio (ISO, UTC)' })
  @IsDateString()
  start!: string;

  @ApiProperty({ example: '2026-07-01T14:00:00.000Z', description: 'Fin (ISO, UTC)' })
  @IsDateString()
  end!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  venueId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional({ description: 'Ubicación del profesional (junto con lng) para buscar por cercanía' })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({ description: 'Ubicación del profesional (junto con lat) para buscar por cercanía' })
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({ default: 15, description: 'Radio de búsqueda en km (solo si se manda lat/lng)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  radiusKm?: number;

  @ApiPropertyOptional({
    description:
      'Rubro habilitado del espacio (ej. solo barberías). Un espacio sin rubros declarados ' +
      'se considera apto para todos y siempre aparece.',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
