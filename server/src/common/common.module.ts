import { Global, Module } from '@nestjs/common';
import { StudentOwnershipGuard } from './guards/student-ownership.guard';
import { OwnershipService } from './services/ownership.service';
import { StudentWorkTrackerService } from './services/student-work-tracker.service';

@Global()
@Module({
  providers: [OwnershipService, StudentOwnershipGuard, StudentWorkTrackerService],
  exports: [OwnershipService, StudentOwnershipGuard, StudentWorkTrackerService],
})
export class CommonModule {}
