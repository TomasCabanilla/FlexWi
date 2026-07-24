import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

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
}
