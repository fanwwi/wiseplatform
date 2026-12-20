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
  UseGuards,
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
import { StudentScopeParam } from '../../common/decorators/student-scope.decorator';
import { StudentOwnershipGuard } from '../../common/guards/student-ownership.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { DeadlinesService } from './deadlines.service';
import {
  CreateDeadlineDto,
  ListDeadlinesQueryDto,
  RescheduleDeadlineDto,
  UpdateDeadlineDto,
} from './dto/deadlines.dto';

@ApiTags('Deadlines')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('deadlines')
export class DeadlinesController {
  constructor(private readonly deadlinesService: DeadlinesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List role-scoped deadlines with pagination, date range, overdue filters, and summary metrics',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDeadlinesQueryDto,
  ) {
    return this.deadlinesService.findAll(user, query);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Create a student deadline (Admin or active Primary Curator only)',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDeadlineDto,
  ) {
    return this.deadlinesService.create(user, dto);
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary:
      'List deadlines and reschedule history for a student (guard + service ownership enforced)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.deadlinesService.findByStudent(user, studentId);
  }

  @Get(':deadlineId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get single deadline detail and reschedule history' })
  findById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deadlineId', ParseUUIDPipe) deadlineId: string,
  ) {
    return this.deadlinesService.findById(user, deadlineId);
  }

  @Patch(':deadlineId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Update deadline metadata or completion status (Admin or active Primary Curator only)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deadlineId', ParseUUIDPipe) deadlineId: string,
    @Body() dto: UpdateDeadlineDto,
  ) {
    return this.deadlinesService.update(user, deadlineId, dto);
  }

  @Post(':deadlineId/reschedule')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Reschedule a deadline with mandatory reason, preserving initial deadline and recording audit history',
  })
  reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deadlineId', ParseUUIDPipe) deadlineId: string,
    @Body() dto: RescheduleDeadlineDto,
  ) {
    return this.deadlinesService.reschedule(user, deadlineId, dto);
  }

  @Delete(':deadlineId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Soft-archive a deadline (Admin or active Primary Curator only)',
  })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deadlineId', ParseUUIDPipe) deadlineId: string,
  ) {
    return this.deadlinesService.archive(user, deadlineId);
  }

  @Delete(':deadlineId/permanent')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Permanently delete an archived deadline (Admin only)',
  })
  deletePermanent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deadlineId', ParseUUIDPipe) deadlineId: string,
  ) {
    return this.deadlinesService.deletePermanent(user, deadlineId);
  }
}
