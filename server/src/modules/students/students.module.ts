import { Module } from '@nestjs/common';
import { InvitationsModule } from '../invitations/invitations.module';
import { AcademicProfileController } from './academic-profile.controller';
import { AcademicProfileService } from './academic-profile.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  imports: [InvitationsModule],
  controllers: [StudentsController, AcademicProfileController],
  providers: [StudentsService, AcademicProfileService],
  exports: [StudentsService, AcademicProfileService],
})
export class StudentsModule {}
