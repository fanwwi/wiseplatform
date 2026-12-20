import { Module } from '@nestjs/common';
import { CuratorsModule } from '../curators/curators.module';
import { MentorsModule } from '../mentors/mentors.module';
import { StudentsModule } from '../students/students.module';
import { ArchiveController } from './archive.controller';
import { ArchiveService } from './archive.service';

@Module({
  imports: [StudentsModule, CuratorsModule, MentorsModule],
  controllers: [ArchiveController],
  providers: [ArchiveService],
  exports: [ArchiveService],
})
export class ArchiveModule {}
