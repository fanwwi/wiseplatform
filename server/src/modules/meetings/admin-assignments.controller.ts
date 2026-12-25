import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { AssignmentsService } from '../assignments/assignments.service';
import { ListAssignmentsQueryDto } from '../assignments/dto/assignments.dto';
import {
  AdminCreateStaffTaskDto,
  AdminUpdateStaffTaskDto,
  ListAdminStaffTasksQueryDto,
} from './dto/meetings.dto';
import { MeetingsService } from './meetings.service';

@ApiTags('Admin Assignments')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('admin/assignments')
export class AdminAssignmentsController {
  constructor(
    private readonly assignmentsService: AssignmentsService,
    private readonly meetingsService: MeetingsService,
  ) {}

  @Get('summary')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Get strictly separated non-overlapping counters for Student Assignments, Curator Tasks, and Mentor Tasks (Admin only)',
  })
  getSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.meetingsService.getAdminAssignmentsSummary(user);
  }

  @Get('students')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'List exclusively student-facing assignments/homework with server-side filters and pagination (Admin only)',
  })
  listStudentAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAssignmentsQueryDto,
  ) {
    return this.assignmentsService.findAll(user, query);
  }

  @Get('curator-tasks')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'List exclusively Curator personal/operational tasks (personal tasks, curator Student Requests, private meeting follow-ups) (Admin only)',
  })
  listCuratorTasks(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAdminStaffTasksQueryDto,
  ) {
    return this.meetingsService.listAdminStaffTasks(
      user,
      UserRole.CURATOR,
      query,
    );
  }

  @Get('mentor-tasks')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'List exclusively Mentor personal/operational tasks (personal tasks, mentor Student Requests, private meeting follow-ups) (Admin only)',
  })
  listMentorTasks(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAdminStaffTasksQueryDto,
  ) {
    return this.meetingsService.listAdminStaffTasks(
      user,
      UserRole.MENTOR,
      query,
    );
  }

  @Get('staff-tasks/:taskId')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Get detail of a Curator or Mentor operational task (Admin only)',
  })
  getStaffTaskById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    return this.meetingsService.getAdminStaffTaskById(user, taskId);
  }

  @Post('staff-tasks')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Create an operational task explicitly assigned to a Curator or Mentor (never creates student homework) (Admin only)',
  })
  createStaffTask(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdminCreateStaffTaskDto,
  ) {
    return this.meetingsService.createAdminStaffTask(user, dto);
  }

  @Patch('staff-tasks/:taskId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Update a Curator or Mentor operational task status, deadline, priority, or content (Admin only)',
  })
  updateStaffTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: AdminUpdateStaffTaskDto,
  ) {
    return this.meetingsService.updateAdminStaffTask(user, taskId, dto);
  }

  @Delete('staff-tasks/:taskId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Archive a Curator or Mentor operational task without affecting meetings or Student Requests (Admin only)',
  })
  deleteStaffTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    return this.meetingsService.deleteAdminStaffTask(user, taskId);
  }
}
