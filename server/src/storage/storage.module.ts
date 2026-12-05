import { Global, Module } from '@nestjs/common';
import { S3StorageProvider } from './s3-storage.provider';
import { STORAGE_PROVIDER_TOKEN } from './storage.interface';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [
    S3StorageProvider,
    {
      provide: STORAGE_PROVIDER_TOKEN,
      useExisting: S3StorageProvider,
    },
    StorageService,
  ],
  exports: [StorageService, STORAGE_PROVIDER_TOKEN],
})
export class StorageModule {}
