import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AvailabilityController, MeetingsController],
  providers: [AvailabilityService, MeetingsService],
  exports: [AvailabilityService, MeetingsService],
})
export class MeetingsModule {}
