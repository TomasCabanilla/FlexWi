import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

/** Query del callback OAuth de Mercado Pago (?code=...&state=...). */
export class OAuthCallbackQueryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(512)
  code!: string;

  @ApiProperty({ description: 'state firmado que emitimos al iniciar el OAuth (CSRF).' })
  @IsString()
  @MaxLength(1024)
  state!: string;
}
