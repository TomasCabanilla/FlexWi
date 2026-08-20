import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PresignedUpload, STORAGE_PROVIDER, StoragePort } from './ports/storage.port';

const EXT_BY_CONTENT_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

/** Tope de tamaño para documentos KYC (10 MB). */
const MAX_KYC_BYTES = 10 * 1024 * 1024;

/**
 * KYC sobre storage privado (CLAUDE.md §4): genera la fileKey y el POST/URL FIRMADOS.
 * La DB guarda solo la fileKey (no contiene ids de negocio); nunca se expone una URL pública
 * ni el contenido. El POST firmado ata Content-Type y tamaño; la descarga fuerza adjunto.
 */
@Injectable()
export class KycService {
  constructor(@Inject(STORAGE_PROVIDER) private readonly storage: StoragePort) {}

  private buildKey(scope: 'professional' | 'owner', contentType: string): string {
    const ext = EXT_BY_CONTENT_TYPE[contentType] ?? 'bin';
    return `kyc/${scope}/${randomUUID()}.${ext}`;
  }

  async requestUpload(
    scope: 'professional' | 'owner',
    contentType: string,
  ): Promise<{ fileKey: string; upload: PresignedUpload }> {
    const fileKey = this.buildKey(scope, contentType);
    const upload = await this.storage.getSignedUpload(fileKey, contentType, MAX_KYC_BYTES);
    return { fileKey, upload };
  }

  /** URL firmada de descarga de corta duración (para el dueño del doc o un admin revisor). */
  signedDownload(fileKey: string): Promise<string> {
    return this.storage.getSignedDownloadUrl(fileKey);
  }
}
