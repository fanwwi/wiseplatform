import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  CreateBroadcastDto,
  ListNotificationsQueryDto,
  SendStaffReminderDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List authenticated user notifications with pagination, filters, and unread count',
  })
  findMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notificationsService.findForUser(user.id, query);
  }

  @Get('unread-count')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get unread notification badge count for current user' })
  getUnreadCount(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.getUnreadCount(user.id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Mark all notifications as read for current user' })
  markAllAsRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(user.id);
  }

  @Get('preferences')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get notification delivery preferences for current user' })
  getPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.getPreferences(user.id);
  }

  @Patch('preferences')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Update notification delivery preferences for current user' })
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.notificationsService.updatePreferences(user.id, dto);
  }

  @Get('broadcasts')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'List sent notification broadcasts (role-scoped)' })
  listBroadcasts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.notificationsService.listBroadcasts(user, query.page, query.limit);
  }

  @Post('broadcasts')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Send one-way notification broadcast (Admin: any scope; Curator: own Primary students only)',
  })
  createBroadcast(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBroadcastDto,
  ) {
    return this.notificationsService.createBroadcast(user, dto);
  }

  @Post('reminders/send')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Send a direct reminder notification to selected curators and/or mentors (Admin only)',
  })
  sendStaffReminder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendStaffReminderDto,
  ) {
    return this.notificationsService.sendStaffReminder(user, dto);
  }

  @Post('reminders/run')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Trigger idempotent deadline, meeting, overdue, and >2-day student inactivity reminders (Admin only)',
  })
  async runReminders() {
    const [deadlineRes, inactivityRes] = await Promise.all([
      this.notificationsService.runDeadlineReminders(),
      this.notificationsService.runStudentInactivityReminders(),
    ]);
    return {
      ...deadlineRes,
      sentInactivityReminders: inactivityRes.sentReminders,
      sentAdminInactivityReminders: inactivityRes.sentAdminReminders ?? 0,
      checkedInactivityAssignments: inactivityRes.checkedAssignments,
    };
  }

  @Post('reminders/inactivity/run')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Trigger idempotent >2-day student inactivity reminders for curators and admins (Admin only)',
  })
  runInactivityReminders() {
    return this.notificationsService.runStudentInactivityReminders();
  }

  @Patch(':notificationId/read')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Mark a single notification as read' })
  markAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notificationsService.markAsRead(user.id, notificationId);
  }

  @Delete(':notificationId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Archive/dismiss a notification' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notificationsService.archiveNotification(user.id, notificationId);
  }
}
