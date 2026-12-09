import { Module } from '@nestjs/common';
import { AcademicProfileController } from './academic-profile.controller';
import { AcademicProfileService } from './academic-profile.service';
import { StudentGroupsService } from './student-groups.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  controllers: [StudentsController, AcademicProfileController],
  providers: [StudentsService, StudentGroupsService, AcademicProfileService],
  exports: [StudentsService, StudentGroupsService, AcademicProfileService],
})
export class StudentsModule {}
