import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  DownloadDisposition,
  HeadObjectResult,
  PresignedUrlResult,
  STORAGE_PROVIDER_TOKEN,
  StorageProvider,
  UploadPrivateObjectInput,
  UploadPrivateObjectResult,
} from './storage.interface';

@Injectable()
export class StorageService {
  constructor(
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly provider: StorageProvider,
  ) {}

  getProviderName(): string {
    return this.provider.providerName;
  }

  isConfigured(): boolean {
    return this.provider.isConfigured();
  }

  /**
   * Builds a deterministic, non-guessable, private object storage key scoped
   * to a student and category (never exposed as a public URL).
   */
  buildPrivateStudentObjectKey(
    studentId: string,
    folder: 'documents' | 'submissions' | 'requests' | 'avatars',
    originalFileName: string,
  ): string {
    const sanitizedName = originalFileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    return `private/students/${studentId}/${folder}/${randomUUID()}-${sanitizedName}`;
  }

  uploadPrivateObject(
    input: UploadPrivateObjectInput,
  ): Promise<UploadPrivateObjectResult> {
    return this.provider.uploadPrivateObject(input);
  }

  getPresignedDownloadUrl(
    key: string,
    expiresInSeconds?: number,
    downloadFileName?: string,
    disposition: DownloadDisposition = 'attachment',
    responseContentType?: string,
  ): Promise<PresignedUrlResult> {
    return this.provider.getPresignedDownloadUrl(
      key,
      expiresInSeconds,
      downloadFileName,
      disposition,
      responseContentType,
    );
  }

  getPresignedUploadUrl(
    key: string,
    contentType: string,
    contentLengthBytes?: number,
    expiresInSeconds?: number,
  ): Promise<PresignedUrlResult> {
    return this.provider.getPresignedUploadUrl(
      key,
      contentType,
      contentLengthBytes,
      expiresInSeconds,
    );
  }

  headObject(key: string): Promise<HeadObjectResult> {
    return this.provider.headObject(key);
  }

  getObjectPrefixBytes(key: string, maxBytes = 65536): Promise<Buffer | null> {
    if (typeof this.provider.getObjectPrefixBytes === 'function') {
      return this.provider.getObjectPrefixBytes(key, maxBytes);
    }
    return Promise.resolve(null);
  }

  deleteObject(key: string): Promise<void> {
    return this.provider.deleteObject(key);
  }
}
