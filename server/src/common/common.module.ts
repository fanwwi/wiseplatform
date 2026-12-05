import { Global, Module } from '@nestjs/common';
import { StudentOwnershipGuard } from './guards/student-ownership.guard';
import { OwnershipService } from './services/ownership.service';

@Global()
@Module({
  providers: [OwnershipService, StudentOwnershipGuard],
  exports: [OwnershipService, StudentOwnershipGuard],
})
export class CommonModule {}
