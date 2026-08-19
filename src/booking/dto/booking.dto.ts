import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/** Alquiler proactivo: el profesional reserva un bloque en un espacio (sin cliente). */
export class CreateRentalDto {
  @ApiProperty()
  @IsUUID()
  spaceId!: string;

  @ApiProperty({ example: '2026-07-01T16:00:00.000Z' })
  @IsDateString()
  startDatetime!: string;

  @ApiProperty({ example: '2026-07-01T20:00:00.000Z' })
  @IsDateString()
  endDatetime!: string;
}

/** El cliente pide un turno: profesional + servicios + horario exacto + su ubicación. */
export class RequestAppointmentDto {
  @ApiProperty()
  @IsUUID()
  professionalId!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  serviceIds!: string[];

  @ApiProperty({ example: '2026-07-01T16:00:00.000Z' })
  @IsDateString()
  startDatetime!: string;

  @ApiProperty()
  @IsLatitude()
  clientRefLatitude!: number;

  @ApiProperty()
  @IsLongitude()
  clientRefLongitude!: number;
}

/** El profesional propone un local/espacio para el turno. */
export class ProposeLocationDto {
  @ApiProperty()
  @IsUUID()
  venueId!: string;

  @ApiProperty()
  @IsUUID()
  spaceId!: string;
}

/** El cliente acepta o rechaza el local propuesto. */
export class RespondProposalDto {
  @ApiProperty()
  @IsBoolean()
  accept!: boolean;

  @ApiPropertyOptional({
    description:
      'Token de tarjeta (del SDK de MP) para autorizar el pago del servicio al aceptar. ' +
      'Si se omite, el turno se confirma sin cobro (se cablea el pago cuando el front lo envía).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cardToken?: string;

  @ApiPropertyOptional({
    description: 'RewardRedemption a aplicar como descuento (financiado de la comisión, con tope).',
  })
  @IsOptional()
  @IsUUID()
  redemptionId?: string;

  @ApiPropertyOptional({
    description: 'Código de promo del profesional (pro-funded: el pro absorbe; baja el precio del cliente).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  promoCode?: string;
}

export class CancelAppointmentDto {
  @ApiPropertyOptional({ description: 'Motivo libre; queda en AuditLog para eventuales disputas.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
