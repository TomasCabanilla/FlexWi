import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DisputeStatus } from '@prisma/client';
import { IsDateString, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class ExtendRentalDto {
  @ApiProperty({ example: '2026-07-01T19:00:00.000Z', description: 'Nueva hora de fin (posterior)' })
  @IsDateString()
  newEndDatetime!: string;
}

export class OpenDisputeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(500)
  reason!: string;
}

const RESOLUTIONS = [
  DisputeStatus.RESOLVED_OWNER,
  DisputeStatus.RESOLVED_PROFESSIONAL,
  DisputeStatus.RESOLVED_SPLIT,
] as const;

export class ResolveDisputeDto {
  @ApiProperty({ enum: RESOLUTIONS })
  @IsIn(RESOLUTIONS as unknown as DisputeStatus[])
  resolution!: DisputeStatus;

  @ApiPropertyOptional({ description: 'Horas a facturar tras la resolución (override, >= 0).' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'actualHours debe ser un decimal no negativo' })
  actualHours?: string;
}
