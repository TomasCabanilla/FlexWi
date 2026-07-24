import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifrado en reposo a nivel app (AES-256-GCM) — CLAUDE.md §4.
 * Cifra PaymentSellerAccount.accessToken/refreshToken y SavedPaymentMethod.gatewayCardToken
 * para que el plaintext NUNCA toque la DB ni los logs de queries.
 *
 * Formato del ciphertext (todo base64, separado por ':'):
 *   keyId:iv:authTag:cipherText
 * El keyId se guarda junto al ciphertext para permitir rotación de claves.
 */
@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly key: Buffer;
  private readonly keyId: string;
  private static readonly ALGO = 'aes-256-gcm';
  private static readonly IV_BYTES = 12;

  constructor(private readonly config: ConfigService) {
    const rawKey = this.config.get<string>('encryption.key', { infer: true } as never) as string;
    this.keyId = this.config.get<string>('encryption.keyId', { infer: true } as never) as string;
    this.key = this.parseKey(rawKey);
  }

  private parseKey(raw: string): Buffer {
    const b64 = raw.startsWith('base64:') ? raw.slice('base64:'.length) : raw;
    const buf = Buffer.from(b64, 'base64');
    if (buf.length !== 32) {
      throw new Error('ENCRYPTION_KEY debe ser 32 bytes en base64 (AES-256-GCM)');
    }
    return buf;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(EncryptionService.IV_BYTES);
    const cipher = createCipheriv(EncryptionService.ALGO, this.key, iv);
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [this.keyId, iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(
      ':',
    );
  }

  decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 4) {
      throw new Error('Ciphertext con formato inválido');
    }
    const [, ivB64, tagB64, ctB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const ct = Buffer.from(ctB64, 'base64');
    const decipher = createDecipheriv(EncryptionService.ALGO, this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  }
}
