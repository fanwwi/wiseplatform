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

export interface HeadObjectResult {
  exists: boolean;
  contentLength?: number;
  contentType?: string;
}

export type DownloadDisposition = 'attachment' | 'inline';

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
    downloadFileName?: string,
    disposition?: DownloadDisposition,
    responseContentType?: string,
  ): Promise<PresignedUrlResult>;
  getPresignedUploadUrl(
    key: string,
    contentType: string,
    contentLengthBytes?: number,
    expiresInSeconds?: number,
  ): Promise<PresignedUrlResult>;
  headObject(key: string): Promise<HeadObjectResult>;
  getObjectPrefixBytes?(key: string, maxBytes?: number): Promise<Buffer | null>;
  deleteObject(key: string): Promise<void>;
}
