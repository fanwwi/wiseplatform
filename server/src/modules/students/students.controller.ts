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
import { AssignMentorDto, UnassignMentorDto } from './dto/assign-mentor.dto';
import { CreateStudentDto } from './dto/create-student.dto';
import {
  CreateStudentGroupDto,
  ListStudentGroupsQueryDto,
  ManageGroupMembersDto,
  UpdateStudentGroupDto,
} from './dto/groups.dto';
import { ListStudentsQueryDto } from './dto/list-students-query.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { StudentGroupsService } from './student-groups.service';
import { StudentsService } from './students.service';

@ApiTags('Students')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized — authentication required' })
@ApiResponse({ status: 403, description: 'Forbidden — insufficient role or student ownership permissions' })
@Controller('students')
export class StudentsController {
  constructor(
    private readonly studentsService: StudentsService,
    private readonly groupsService: StudentGroupsService,
  ) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Create a new student profile (Admin, active Curator, or active Mentor; Curator/Mentor is auto-assigned in their own role)',
  })
  @ApiResponse({ status: 201, description: 'Student created' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudentDto,
  ) {
    return this.studentsService.createStudent(user, dto);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List students visible to the authenticated user with pagination, search, filters, and sorting',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentsQueryDto,
  ) {
    return this.studentsService.findVisibleStudents(user, query);
  }

  // =========================================================================
  // STUDENT GROUPS (must be registered before :studentId)
  // =========================================================================

  @Get('groups')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'List active student groups with role-scoped active members (Admin: all; Curator/Mentor: own assigned students)',
  })
  listGroups(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentGroupsQueryDto,
  ) {
    return this.groupsService.listGroups(user, query);
  }

  @Post('groups')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create a student group (Admin, Curator & Mentor)' })
  createGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudentGroupDto,
  ) {
    return this.groupsService.createGroup(user, dto);
  }

  @Patch('groups/:groupId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Update a student group name or description' })
  updateGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: UpdateStudentGroupDto,
  ) {
    return this.groupsService.updateGroup(user, groupId, dto);
  }

  @Post('groups/:groupId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Archive a student group (Admin only)' })
  archiveGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    return this.groupsService.archiveGroup(user, groupId);
  }

  @Post('groups/:groupId/members')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Add students to a group (Admin: any active student; Curator/Mentor: own assigned students only)',
  })
  addGroupMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: ManageGroupMembersDto,
  ) {
    return this.groupsService.addGroupMembers(user, groupId, dto.studentIds);
  }

  @Delete('groups/:groupId/members/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Remove a student from a group while preserving membership history (Admin, Primary Curator, or assigned Mentor)',
  })
  removeGroupMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.groupsService.removeGroupMember(user, groupId, studentId);
  }

  @Get('groups/:groupId/history')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get student group membership history (role-scoped)',
  })
  getGroupHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    return this.groupsService.getGroupHistory(user, groupId);
  }

  @Get(':studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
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

  @Get(':studentId/discipline')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Get per-student real-time discipline & timeliness analytics (TZ §6.5)',
  })
  getDisciplineAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.getStudentDisciplineAnalytics(user, studentId);
  }

  @Patch(':studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Update student information (Admin, active Primary Curator, assigned Mentor, or self Student; Secondary Curator read-only)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: UpdateStudentDto,
  ) {
    return this.studentsService.updateStudent(user, studentId, dto);
  }

  @Get(':studentId/credentials')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Pragma', 'no-cache')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Retrieve stored login credentials for a student (Admin only)',
  })
  getCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.getStudentCredentials(user, studentId);
  }

  @Post(':studentId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Archive a student account and revoke active tokens (Admin, assigned Curator, or assigned Mentor)',
  })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.archiveStudent(user, studentId);
  }

  @Post(':studentId/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Restore an archived student account (Admin, assigned Curator, or assigned Mentor)' })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.restoreStudent(user, studentId);
  }

  @Delete(':studentId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Permanently delete a student profile and user account (Admin only)',
  })
  deleteStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.deleteStudent(user, studentId);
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

  @Delete(':studentId/primary-curator')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Remove the active Primary Curator from a student while preserving history and Mentor assignments (Admin only)',
  })
  removePrimaryCurator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto?: UnassignCuratorDto,
  ) {
    return this.studentsService.removePrimaryCurator(user, studentId, dto?.reason);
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'staff-read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'View active and historical curator assignments for a student (Admin, assigned Curators & assigned Mentors)',
  })
  getCuratorHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.getCuratorAssignmentHistory(user, studentId);
  }

  @Put(':studentId/mentor')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Assign or reassign a student Mentor while preserving history and Curator assignments (Admin only)',
  })
  assignMentor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: AssignMentorDto,
  ) {
    return this.studentsService.assignMentor(user, studentId, dto);
  }

  @Delete(':studentId/mentor')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Remove the active Mentor from a student while preserving history and Curator assignments (Admin only)',
  })
  removeMentor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto?: UnassignMentorDto,
  ) {
    return this.studentsService.removeMentor(user, studentId, dto?.reason);
  }

  @Get(':studentId/mentor-history')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'staff-read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'View active and historical mentor assignments for a student (Admin, assigned Curators & assigned Mentors)',
  })
  getMentorHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.studentsService.getMentorAssignmentHistory(user, studentId);
  }
}
