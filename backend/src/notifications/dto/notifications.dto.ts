import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DevicePlatform } from '@prisma/client';

// Los tokens FCM son cadenas opacas largas (~140+ chars). Un piso descarta basura trivial.
const FCM_TOKEN_MIN = 32;
const FCM_TOKEN_MAX = 4096;

export class RegisterDeviceDto {
  @ApiProperty({ description: 'Token de registro FCM del dispositivo.' })
  @IsString()
  @MinLength(FCM_TOKEN_MIN)
  @MaxLength(FCM_TOKEN_MAX)
  deviceToken!: string;

  @ApiProperty({ enum: DevicePlatform })
  @IsEnum(DevicePlatform)
  platform!: DevicePlatform;
}

export class UnregisterDeviceDto {
  @ApiProperty()
  @IsString()
  @MinLength(FCM_TOKEN_MIN)
  @MaxLength(FCM_TOKEN_MAX)
  deviceToken!: string;
}

export class ListNotificationsQueryDto {
  @ApiPropertyOptional({ description: 'Solo no leídas.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unread?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 30 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : parseInt(value, 10)))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'Cursor: id de la última notificación de la página previa.' })
  @IsOptional()
  @IsUUID()
  cursor?: string;
}
