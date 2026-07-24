import { Global, Module } from '@nestjs/common';
import { EncryptionService } from './encryption.service';

/** Global: payments/auth pueden inyectar EncryptionService sin reimportar. */
@Global()
@Module({
  providers: [EncryptionService],
  exports: [EncryptionService],
})
export class CryptoModule {}
