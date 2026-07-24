import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import {
  IsDateString,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** Solo se pueden solicitar roles que requieren aprobación (no CLIENT ni ADMIN). */
export class RequestRoleDto {
  @ApiProperty({ enum: [UserRole.PROFESSIONAL, UserRole.OWNER] })
  @IsIn([UserRole.PROFESSIONAL, UserRole.OWNER])
  role!: UserRole;
}

export class SetActiveRoleDto {
  @ApiProperty({ enum: [UserRole.CLIENT, UserRole.PROFESSIONAL, UserRole.OWNER] })
  @IsIn([UserRole.CLIENT, UserRole.PROFESSIONAL, UserRole.OWNER])
  role!: UserRole;
}

export class UpdateClientProfileDto {
  @ApiPropertyOptional({ example: '1995-08-21' })
  @IsOptional()
  @IsDateString()
  birthdate?: string;

  @ApiPropertyOptional({ description: 'Ubicación de referencia (PII; uso mínimo)' })
  @IsOptional()
  @IsLatitude()
  refLatitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  refLongitude?: number;
}

export class RejectRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(280)
  reason?: string;
}
