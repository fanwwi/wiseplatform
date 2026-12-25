import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  CancelMeetingDto,
  CreateFollowUpTaskDto,
  CreateMeetingDto,
  CreateMeetingHomeworkDto,
  CreateMeetingStaffTaskDto,
  ListMeetingsQueryDto,
  ListStaffTasksQueryDto,
  SaveMeetingNotesDto,
  UpdateFollowUpTaskDto,
  UpdateMeetingDto,
  UpdateMeetingHomeworkDto,
  UpdateMeetingStaffTaskDto,
} from './dto/meetings.dto';
import { MeetingsService } from './meetings.service';

@ApiTags('Meetings')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List meetings scoped to the current user role' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListMeetingsQueryDto,
  ) {
    return this.meetingsService.findAll(user, query);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Book a new meeting with server-side conflict & availability validation',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMeetingDto,
  ) {
    return this.meetingsService.createMeeting(user, dto);
  }

  @Get('staff-tasks/workspace')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Unified personal "My Tasks" workspace combining the authenticated employee’s assigned Student Requests, post-meeting follow-ups, and standalone personal tasks',
  })
  getPersonalTasksWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStaffTasksQueryDto,
  ) {
    return this.meetingsService.getPersonalTasksWorkspace(user, query);
  }

  @Get('staff-tasks')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'List private Advisor (Curator/Mentor/Admin) tasks and notes owned strictly by the current staff user',
  })
  listStaffTasks(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStaffTasksQueryDto,
  ) {
    return this.meetingsService.listStaffTasks(user, query);
  }

  @Get('staff-tasks/:taskId')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get a single private personal staff task (owner only)',
  })
  getStaffTaskById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    return this.meetingsService.getStaffTaskById(user, taskId);
  }

  @Post('staff-tasks')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Create a private post-meeting Advisor task or note for yourself (never visible to students)',
  })
  createStaffTask(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMeetingStaffTaskDto,
  ) {
    return this.meetingsService.createStaffTask(user, dto);
  }

  @Patch('staff-tasks/:taskId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Update or complete your private post-meeting Advisor task/note',
  })
  updateStaffTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: UpdateMeetingStaffTaskDto,
  ) {
    return this.meetingsService.updateStaffTask(user, taskId, dto);
  }

  @Delete('staff-tasks/:taskId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Archive/remove your private post-meeting Advisor task/note',
  })
  deleteStaffTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    return this.meetingsService.deleteStaffTask(user, taskId);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get meeting details by ID' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.meetingsService.findOne(user, id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Edit or reschedule an authorized meeting' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMeetingDto,
  ) {
    return this.meetingsService.updateMeeting(user, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Cancel a scheduled or rescheduled meeting' })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelMeetingDto,
  ) {
    return this.meetingsService.cancelMeeting(user, id, dto);
  }

  @Patch(':id/notes')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Save draft or publish structured meeting notes (Admin, Curator, Mentor only)',
  })
  saveNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveMeetingNotesDto,
  ) {
    return this.meetingsService.saveMeetingNotes(user, id, dto);
  }

  @Post(':id/publish-workspace')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Publish meeting notes and all draft follow-up tasks with a single deduplicated student notification',
  })
  publishWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.meetingsService.publishMeetingWorkspace(user, id);
  }

  @Post(':id/follow-up-tasks')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Add a follow-up task to a meeting' })
  createFollowUpTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateFollowUpTaskDto,
  ) {
    return this.meetingsService.createFollowUpTask(user, id, dto);
  }

  @Patch(':id/follow-up-tasks/:taskId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Update a meeting follow-up task (Staff edit/publish; Student can only mark published tasks complete)',
  })
  updateFollowUpTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: UpdateFollowUpTaskDto,
  ) {
    return this.meetingsService.updateFollowUpTask(user, id, taskId, dto);
  }

  @Delete(':id/follow-up-tasks/:taskId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Archive/remove a meeting follow-up task' })
  deleteFollowUpTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    return this.meetingsService.deleteFollowUpTask(user, id, taskId);
  }

  @Post(':id/homework')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Create homework from a meeting directly in the existing WISE Assignments system',
  })
  createHomework(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMeetingHomeworkDto,
  ) {
    return this.meetingsService.createMeetingHomework(user, id, dto);
  }

  @Patch(':id/homework/:assignmentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Edit homework created from a meeting inside the Assignments system',
  })
  updateHomework(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: UpdateMeetingHomeworkDto,
  ) {
    return this.meetingsService.updateMeetingHomework(
      user,
      id,
      assignmentId,
      dto,
    );
  }
}
