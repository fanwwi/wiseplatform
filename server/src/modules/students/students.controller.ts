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
  Put,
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
import {
  AssignPrimaryCuratorDto,
  AssignSecondaryCuratorDto,
  UnassignCuratorDto,
} from './dto/assign-curator.dto';
import { CreateStudentDto } from './dto/create-student.dto';
import { ListStudentsQueryDto } from './dto/list-students-query.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { StudentsService } from './students.service';

@ApiTags('Students')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized — authentication required' })
@ApiResponse({ status: 403, description: 'Forbidden — insufficient role or student ownership permissions' })
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a new student profile and inactive user account (Admin only)' })
  @ApiResponse({ status: 201, description: 'Student created' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudentDto,
  ) {
    return this.studentsService.createStudent(user, dto);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List students visible to the authenticated user with pagination, search, filters, and sorting',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentsQueryDto,
  ) {
    return this.studentsService.findVisibleStudents(user, query);
  }

  @Get(':studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Get detailed 360° student profile (guard + service ownership enforced)',
  })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.findOneById(user, studentId);
  }

  @Patch(':studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Update student information (Admin, active Primary Curator, or self Student; Secondary Curator read-only)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: UpdateStudentDto,
  ) {
    return this.studentsService.updateStudent(user, studentId, dto);
  }

  @Post(':studentId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Archive a student account and revoke active tokens/invitations (Admin only)',
  })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.archiveStudent(user, studentId);
  }

  @Put(':studentId/primary-curator')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Assign or change a student Primary Curator while preserving historical assignments (Admin only)',
  })
  assignPrimaryCurator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: AssignPrimaryCuratorDto,
  ) {
    return this.studentsService.assignPrimaryCurator(user, studentId, dto);
  }

  @Post(':studentId/secondary-curators')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Assign a Secondary (read-only/advisory) Curator to a student (Admin only)',
  })
  assignSecondaryCurator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: AssignSecondaryCuratorDto,
  ) {
    return this.studentsService.assignSecondaryCurator(user, studentId, dto);
  }

  @Delete(':studentId/secondary-curators/:curatorId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Deactivate a Secondary Curator assignment while preserving history (Admin only)',
  })
  removeSecondaryCurator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
    @Body() dto?: UnassignCuratorDto,
  ) {
    return this.studentsService.removeSecondaryCurator(
      user,
      studentId,
      curatorId,
      dto?.reason,
    );
  }

  @Get(':studentId/curator-history')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @StudentScopeParam('studentId', 'staff-read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'View active and historical curator assignments for a student (Admin & assigned Curators)',
  })
  getCuratorHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.getCuratorAssignmentHistory(user, studentId);
  }
}
