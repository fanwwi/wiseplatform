export interface UploadPrivateObjectInput {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface UploadPrivateObjectResult {
  provider: string;
  bucket: string;
  key: string;
  etag?: string;
}

export interface PresignedUrlResult {
  url: string;
  expiresInSeconds: number;
  expiresAt: string;
}

export const STORAGE_PROVIDER_TOKEN = Symbol('STORAGE_PROVIDER_TOKEN');

export interface StorageProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  uploadPrivateObject(
    input: UploadPrivateObjectInput,
  ): Promise<UploadPrivateObjectResult>;
  getPresignedDownloadUrl(
    key: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUrlResult>;
  getPresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUrlResult>;
  deleteObject(key: string): Promise<void>;
}
