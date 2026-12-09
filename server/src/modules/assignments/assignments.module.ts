import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { AssignmentCategoriesService } from './assignment-categories.service';
import { AssignmentTemplatesService } from './assignment-templates.service';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

@Module({
  imports: [SubmissionsModule, NotificationsModule],
  controllers: [AssignmentsController],
  providers: [
    AssignmentCategoriesService,
    AssignmentTemplatesService,
    AssignmentsService,
  ],
  exports: [
    AssignmentCategoriesService,
    AssignmentTemplatesService,
    AssignmentsService,
  ],
})
export class AssignmentsModule {}
