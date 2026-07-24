import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsUUID } from 'class-validator';

/**
 * Rango temporal de un reporte. Si se omite, el service usa los últimos 30 días y acota la
 * ventana (máx 366 días) para evitar agregaciones sin tope (anti-DoS).
 */
export class AnalyticsRangeQueryDto {
  @ApiPropertyOptional({ description: 'Desde (ISO 8601). Default: hace 30 días.' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'Hasta (ISO 8601). Default: ahora.' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ description: 'Acota a un venue propio (solo owner).' })
  @IsOptional()
  @IsUUID()
  venueId?: string;
}
