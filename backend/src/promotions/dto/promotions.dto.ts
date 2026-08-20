import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DiscountType, RentalPromoEligibility, RentalPromoType } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

const MONEY = /^\d{1,8}(\.\d{1,2})?$/; // hasta 8 enteros + 2 decimales (ARS o %)

// ---------------------------------------- Promo de SERVICIO del profesional (pro-funded)

export class CreatePromotionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  title!: string;

  @ApiProperty({ description: 'Código único que el cliente ingresa al reservar.' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{3,40}$/, { message: 'promoCode: 3-40 alfanuméricos/_/-' })
  promoCode!: string;

  @ApiProperty({ enum: DiscountType })
  @IsEnum(DiscountType)
  discountType!: DiscountType;

  @ApiProperty({ description: 'PERCENTAGE: 10.00 = 10%. FIXED: ARS.' })
  @Matches(MONEY, { message: 'discountValue inválido' })
  discountValue!: string;

  @ApiProperty()
  @IsDateString()
  startsAt!: string;

  @ApiProperty()
  @IsDateString()
  endsAt!: string;

  @ApiPropertyOptional({ description: 'Tope de canjes (opcional).' })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number;

  @ApiPropertyOptional({ description: 'Servicios a los que aplica (vacío = todos los del pro).' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  serviceIds?: string[];
}

export class UpdatePromotionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number;
}

// ---------------------------------------- Promo de ALQUILER del dueño (owner-funded)

export class CreateRentalPromoDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  title!: string;

  @ApiProperty({ enum: RentalPromoType })
  @IsEnum(RentalPromoType)
  promoType!: RentalPromoType;

  @ApiProperty({ description: 'PCT_OFF: %. FIXED_OFF: ARS. FIRST_N_HOURS_FREE: N horas.' })
  @Matches(MONEY, { message: 'value inválido' })
  value!: string;

  @ApiPropertyOptional({ enum: RentalPromoEligibility, default: RentalPromoEligibility.ALL_PROS })
  @IsOptional()
  @IsEnum(RentalPromoEligibility)
  eligibility?: RentalPromoEligibility;

  @ApiPropertyOptional({ description: 'Rating mínimo del pro (para MIN_RATING).' })
  @IsOptional()
  @Matches(/^[0-5](\.\d{1,2})?$/, { message: 'minRating 0-5' })
  minRating?: string;

  @ApiPropertyOptional({ description: 'Venue al que aplica (o todos los del dueño si se omite).' })
  @IsOptional()
  @IsUUID()
  venueId?: string;

  @ApiPropertyOptional({ description: 'Espacio puntual (opcional).' })
  @IsOptional()
  @IsUUID()
  spaceId?: string;

  @ApiProperty()
  @IsDateString()
  startsAt!: string;

  @ApiProperty()
  @IsDateString()
  endsAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  oncePerPro?: boolean;
}

export class UpdateRentalPromoDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number;
}
