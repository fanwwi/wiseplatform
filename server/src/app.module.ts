import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CommonModule } from './common/common.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { BigIntSerializerInterceptor } from './common/interceptors/bigint-serializer.interceptor';
import { validateEnvironment } from './config/env.validation';
import { HealthModule } from './health/health.module';
import { MailModule } from './mail/mail.module';
import { ActivityLogsModule } from './modules/activity-logs/activity-logs.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { ArchiveModule } from './modules/archive/archive.module';
import { AssignmentsModule } from './modules/assignments/assignments.module';
import { AuthModule } from './modules/auth/auth.module';
import { CuratorsModule } from './modules/curators/curators.module';
import { MentorsModule } from './modules/mentors/mentors.module';
import { DeadlinesModule } from './modules/deadlines/deadlines.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { GoalsModule } from './modules/goals/goals.module';
import { GoogleCalendarModule } from './modules/google-calendar/google-calendar.module';
import { IssuesModule } from './modules/issues/issues.module';
import { LearningModule } from './modules/learning/learning.module';
import { MeetingsModule } from './modules/meetings/meetings.module';
import { NotesModule } from './modules/notes/notes.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PresenceModule } from './modules/presence/presence.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RequestsModule } from './modules/requests/requests.module';
import { ResourcesModule } from './modules/resources/resources.module';
import { SettingsModule } from './modules/settings/settings.module';
import { StatisticsModule } from './modules/statistics/statistics.module';
import { StudentsModule } from './modules/students/students.module';
import { SubmissionsModule } from './modules/submissions/submissions.module';
import { UniversitiesModule } from './modules/universities/universities.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { StorageModule } from './storage/storage.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
      envFilePath: ['.env'],
    }),
    PrismaModule,
    RedisModule.forRoot(),
    StorageModule,
    MailModule,
    CommonModule,
    HealthModule,
    // Modular Monolith Domain Modules
    AuthModule,
    UsersModule,
    StudentsModule,
    CuratorsModule,
    MentorsModule,
    AssignmentsModule,
    SubmissionsModule,
    GoalsModule,
    DeadlinesModule,
    MeetingsModule,
    LearningModule,
    UniversitiesModule,
    ApplicationsModule,
    DocumentsModule,
    ResourcesModule,
    NotificationsModule,
    PresenceModule,
    IssuesModule,
    NotesModule,
    ReportsModule,
    StatisticsModule,
    GoogleCalendarModule,
    RequestsModule,
    ActivityLogsModule,
    SettingsModule,
    ArchiveModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: BigIntSerializerInterceptor,
    },
  ],
})
export class AppModule {}
