/**
 * Puerto de almacenamiento privado (CLAUDE.md §4). La DB guarda solo `fileKey`;
 * los documentos KYC se sirven por URL firmada de corta duración, NUNCA URL pública.
 * Adaptador inicial: S3-compatible (sirve AWS S3 y Cloudflare R2).
 */
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface PresignedUpload {
  /** URL del POST multipart. */
  url: string;
  /** Campos que el cliente debe incluir en el form (incluye la policy firmada). */
  fields: Record<string, string>;
}

export interface StoragePort {
  /**
   * POST firmado para SUBIR un objeto. La policy ATA el Content-Type declarado y ACOTA el
   * tamaño (content-length-range), de modo que el cliente no puede subir otro tipo ni un
   * archivo gigante (anti-XSS-almacenado / anti-DoS).
   */
  getSignedUpload(fileKey: string, contentType: string, maxBytes: number): Promise<PresignedUpload>;

  /**
   * URL firmada para DESCARGAR (GET) con TTL corto. Fuerza descarga como adjunto y un
   * Content-Type inerte, así un archivo malicioso almacenado nunca se renderiza inline.
   */
  getSignedDownloadUrl(fileKey: string, downloadName?: string): Promise<string>;

  deleteObject(fileKey: string): Promise<void>;
}
