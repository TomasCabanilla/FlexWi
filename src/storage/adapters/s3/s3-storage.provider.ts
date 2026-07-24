import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { PresignedUpload, StoragePort } from '../../ports/storage.port';

/**
 * Adaptador S3-compatible. Para Cloudflare R2 se usa STORAGE_ENDPOINT + path-style.
 * El bucket debe tener cifrado server-side y ACL público bloqueado (config de infra).
 */
@Injectable()
export class S3StorageProvider implements StoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(private readonly config: ConfigService) {
    const endpoint = this.config.get<string>('storage.endpoint');
    this.bucket = this.config.get<string>('storage.bucket') as string;
    this.ttl = this.config.get<number>('storage.signedUrlTtlSeconds') as number;
    this.client = new S3Client({
      region: this.config.get<string>('storage.region'),
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      credentials: {
        accessKeyId: this.config.get<string>('storage.accessKeyId') as string,
        secretAccessKey: this.config.get<string>('storage.secretAccessKey') as string,
      },
    });
  }

  async getSignedUpload(
    fileKey: string,
    contentType: string,
    maxBytes: number,
  ): Promise<PresignedUpload> {
    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: fileKey,
      // La policy fija el Content-Type y acota el tamaño: el cliente no puede subir otra cosa.
      Fields: { 'Content-Type': contentType },
      Conditions: [['content-length-range', 1, maxBytes]],
      Expires: this.ttl,
    });
    return { url, fields };
  }

  getSignedDownloadUrl(fileKey: string, downloadName?: string): Promise<string> {
    const filename = downloadName ?? fileKey.split('/').pop() ?? 'document';
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: fileKey,
        // Fuerza descarga (no render inline) y tipo inerte → neutraliza XSS almacenado.
        ResponseContentDisposition: `attachment; filename="${filename}"`,
        ResponseContentType: 'application/octet-stream',
      }),
      { expiresIn: this.ttl },
    );
  }

  async deleteObject(fileKey: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: fileKey }));
  }
}
