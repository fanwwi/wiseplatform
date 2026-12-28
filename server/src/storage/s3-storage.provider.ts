import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sanitizeContentDispositionFilename } from '../common/utils/file-validation.util';
import {
  DownloadDisposition,
  HeadObjectResult,
  PresignedUrlResult,
  StorageProvider,
  UploadPrivateObjectInput,
  UploadPrivateObjectResult,
} from './storage.interface';

/**
 * S3-compatible private file storage provider.
 * Works with MinIO locally (STORAGE_ENDPOINT + STORAGE_FORCE_PATH_STYLE=true)
 * and Cloudflare R2 or AWS S3 in production.
 *
 * Security invariant: objects are NEVER uploaded with public ACLs and are ONLY
 * accessed through short-lived presigned URLs after server-side ownership checks.
 */
@Injectable()
export class S3StorageProvider implements StorageProvider {
  readonly providerName = 's3';
  private readonly logger = new Logger(S3StorageProvider.name);
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly defaultTtlSeconds: number;

  constructor(private readonly configService: ConfigService) {
    this.bucket = this.configService.get<string>(
      'STORAGE_BUCKET',
      'wise-private-files',
    );
    this.defaultTtlSeconds = this.configService.get<number>(
      'STORAGE_PRESIGNED_URL_TTL_SECONDS',
      300,
    );

    const accessKeyId = this.configService.get<string>('STORAGE_ACCESS_KEY');
    const secretAccessKey = this.configService.get<string>('STORAGE_SECRET_KEY');
    const endpoint = this.configService.get<string>('STORAGE_ENDPOINT');
    const region = this.configService.get<string>('STORAGE_REGION', 'us-east-1');
    const forcePathStyle = this.configService.get<boolean>(
      'STORAGE_FORCE_PATH_STYLE',
      true,
    );

    if (accessKeyId && secretAccessKey && this.bucket) {
      this.client = new S3Client({
        region,
        ...(endpoint && endpoint.length > 0 ? { endpoint } : {}),
        forcePathStyle,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
      this.logger.log(
        `Initialized private S3-compatible storage provider (bucket="${this.bucket}", pathStyle=${forcePathStyle})`,
      );
    } else {
      this.client = null;
      this.logger.log(
        'S3-compatible storage provider is in standby mode (STORAGE_ACCESS_KEY/STORAGE_SECRET_KEY not set).',
      );
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private requireClient(): S3Client {
    if (!this.client) {
      throw new ServiceUnavailableException(
        'Private object storage is not configured in this environment.',
      );
    }
    return this.client;
  }

  private clampTtl(expiresInSeconds?: number): number {
    const requested = expiresInSeconds ?? this.defaultTtlSeconds;
    return Math.min(Math.max(requested, 30), 3600);
  }

  async uploadPrivateObject(
    input: UploadPrivateObjectInput,
  ): Promise<UploadPrivateObjectResult> {
    const client = this.requireClient();

    // Explicitly never set public ACLs; objects remain strictly private.
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      Metadata: input.metadata,
    });

    const response = await client.send(command);

    return {
      provider: this.providerName,
      bucket: this.bucket,
      key: input.key,
      etag: response.ETag,
    };
  }

  async getPresignedDownloadUrl(
    key: string,
    expiresInSeconds?: number,
    downloadFileName?: string,
    disposition: DownloadDisposition = 'attachment',
    responseContentType?: string,
  ): Promise<PresignedUrlResult> {
    const client = this.requireClient();
    const ttl = this.clampTtl(expiresInSeconds);
    const safeName = downloadFileName
      ? sanitizeContentDispositionFilename(downloadFileName)
      : undefined;
    const effectiveDisposition: DownloadDisposition =
      disposition === 'inline' ? 'inline' : 'attachment';

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: safeName
        ? `${effectiveDisposition}; filename="${safeName}"`
        : effectiveDisposition,
      ...(responseContentType
        ? { ResponseContentType: responseContentType }
        : {}),
    });

    const url = await getSignedUrl(client, command, { expiresIn: ttl });
    return {
      url,
      expiresInSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async getPresignedUploadUrl(
    key: string,
    contentType: string,
    contentLengthBytes?: number,
    expiresInSeconds?: number,
  ): Promise<PresignedUrlResult> {
    const client = this.requireClient();
    const ttl = this.clampTtl(expiresInSeconds);

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ...(typeof contentLengthBytes === 'number' && contentLengthBytes > 0
        ? { ContentLength: contentLengthBytes }
        : {}),
    });

    const url = await getSignedUrl(client, command, { expiresIn: ttl });
    return {
      url,
      expiresInSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const client = this.requireClient();
    try {
      const response = await client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return {
        exists: true,
        contentLength:
          typeof response.ContentLength === 'number'
            ? response.ContentLength
            : undefined,
        contentType: response.ContentType,
      };
    } catch {
      return { exists: false };
    }
  }

  async getObjectPrefixBytes(key: string, maxBytes = 65536): Promise<Buffer | null> {
    const client = this.requireClient();
    try {
      const bounded = Math.max(64, Math.min(maxBytes, 1024 * 1024));
      const response = await client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: `bytes=0-${bounded - 1}`,
        }),
      );
      if (!response.Body || typeof response.Body.transformToByteArray !== 'function') {
        return null;
      }
      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const client = this.requireClient();
    await client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }
}
