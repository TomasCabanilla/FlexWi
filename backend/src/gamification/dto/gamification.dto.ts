import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { RewardType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateRewardDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ minimum: 1, description: 'Costo en puntos.' })
  @IsInt()
  @Min(1)
  pointsCost!: number;

  @ApiProperty({ enum: RewardType })
  @IsEnum(RewardType)
  rewardType!: RewardType;

  @ApiPropertyOptional({ description: 'Para DISCOUNT_PCT: porcentaje (0–100).' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  discountPct?: number;

  @ApiPropertyOptional({
    description: 'Valor en ARS: monto (DISCOUNT_FIXED) o tope/valor del beneficio.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  value?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRewardDto extends PartialType(CreateRewardDto) {}
