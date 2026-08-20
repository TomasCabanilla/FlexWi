import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { DocStatus, DocType } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const ALLOWED_DOC_CONTENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

export class CreateOwnerProfileDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  businessName!: string;

  @ApiPropertyOptional({ description: 'CUIT (11 dígitos)' })
  @IsOptional()
  @Matches(/^\d{11}$/, { message: 'CUIT inválido (11 dígitos)' })
  cuit?: string;
}

export class UpdateOwnerProfileDto extends PartialType(CreateOwnerProfileDto) {}

export class OwnerRequestUploadDto {
  @ApiProperty({ enum: DocType })
  @IsEnum(DocType)
  documentType!: DocType;

  @ApiProperty({ enum: ALLOWED_DOC_CONTENT_TYPES })
  @IsIn(ALLOWED_DOC_CONTENT_TYPES as unknown as string[])
  contentType!: string;
}

export class OwnerReviewDocumentDto {
  @ApiProperty({ enum: [DocStatus.APPROVED, DocStatus.REJECTED] })
  @IsIn([DocStatus.APPROVED, DocStatus.REJECTED])
  status!: DocStatus;
}
