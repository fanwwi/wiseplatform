import { Module } from '@nestjs/common';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';
import { VideoProviderRegistry } from './video-providers/video-provider.registry';

@Module({
  controllers: [LearningController],
  providers: [LearningService, VideoProviderRegistry],
  exports: [LearningService, VideoProviderRegistry],
})
export class LearningModule {}
