import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { SpaceStatus, SpaceType, VenueStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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

export class CreateVenueDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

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

export class UpdateSpaceDto extends PartialType(CreateSpaceDto) {
  @ApiPropertyOptional({ enum: SpaceStatus })
  @IsOptional()
  @IsEnum(SpaceStatus)
  status?: SpaceStatus;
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
