import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminAssignmentsController } from './admin-assignments.controller';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';

@Module({
  imports: [NotificationsModule, AssignmentsModule],
  controllers: [
    AdminAssignmentsController,
    AvailabilityController,
    MeetingsController,
  ],
  providers: [AvailabilityService, MeetingsService],
  exports: [AvailabilityService, MeetingsService],
})
export class MeetingsModule {}
