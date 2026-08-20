import { Global, Module } from '@nestjs/common';
import { S3StorageProvider } from './adapters/s3/s3-storage.provider';
import { KycService } from './kyc.service';
import { STORAGE_PROVIDER } from './ports/storage.port';

/**
 * Puerto/adaptador de storage + KycService. El resto del sistema inyecta el token
 * STORAGE_PROVIDER (nunca el SDK de S3) y KycService para documentos KYC (CLAUDE.md §3-4).
 */
@Global()
@Module({
  providers: [{ provide: STORAGE_PROVIDER, useClass: S3StorageProvider }, KycService],
  exports: [STORAGE_PROVIDER, KycService],
})
export class StorageModule {}
