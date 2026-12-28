import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
import { AllowPendingCurator } from '../../common/decorators/allow-pending-curator.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  AssignStudentsToMentorDto,
  UnassignStudentFromMentorDto,
} from './dto/assign-students-to-mentor.dto';
import { CreateMentorDto } from './dto/create-mentor.dto';
import {
  ListMentorsQueryDto,
  ListMentorStudentsQueryDto,
} from './dto/list-mentors-query.dto';
import { UpdateMentorDto } from './dto/update-mentor.dto';
import { MentorsService } from './mentors.service';

@ApiTags('Mentors')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized — authentication required' })
@ApiResponse({ status: 403, description: 'Forbidden — insufficient role or mentor ownership permissions' })
@Controller('mentors')
export class MentorsController {
  constructor(private readonly mentorsService: MentorsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a new mentor account and profile (Admin only)' })
  @ApiResponse({ status: 201, description: 'Mentor created' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMentorDto,
  ) {
    return this.mentorsService.createMentor(user, dto);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'List all mentors with pagination, search, filters, sorting, and workload metrics (Admin only)',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListMentorsQueryDto,
  ) {
    return this.mentorsService.findAll(user, query);
  }

  @Post('me/activate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.MENTOR)
  @AllowPendingCurator()
  @ApiOperation({
    summary: 'Confirm and activate own PENDING mentor profile (transition PENDING -> ACTIVE)',
  })
  activateMe(@CurrentUser() user: AuthenticatedUser) {
    return this.mentorsService.activateSelf(user);
  }

  @Get('me/students')
  @Roles(UserRole.MENTOR)
  @ApiOperation({
    summary: 'List students currently assigned to the authenticated Mentor',
  })
  getMyStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListMentorStudentsQueryDto,
  ) {
    if (!user.mentorProfileId) {
      throw new ForbiddenException('Mentor profile is not linked.');
    }
    return this.mentorsService.getAssignedStudents(
      user,
      user.mentorProfileId,
      query,
    );
  }

  @Get('me/workload')
  @Roles(UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get workload and student progress analytics for the authenticated Mentor',
  })
  getMyWorkload(@CurrentUser() user: AuthenticatedUser) {
    if (!user.mentorProfileId) {
      throw new ForbiddenException('Mentor profile is not linked.');
    }
    return this.mentorsService.getWorkload(user, user.mentorProfileId);
  }

  @Get(':mentorId')
  @Roles(UserRole.ADMIN, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get detailed mentor profile, assigned students, activity, and workload (Admin or self Mentor)',
  })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.findOneById(user, mentorId);
  }

  @Patch(':mentorId')
  @Roles(UserRole.ADMIN, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Update mentor profile (Admin full access; Mentor permitted self-profile fields only)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
    @Body() dto: UpdateMentorDto,
  ) {
    return this.mentorsService.updateMentor(user, mentorId, dto);
  }

  @Post(':mentorId/activate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Activate a PENDING or INACTIVE mentor account (Admin only)' })
  activate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.activateMentor(user, mentorId);
  }

  @Post(':mentorId/deactivate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Deactivate a mentor account and revoke active sessions (Admin only)' })
  deactivate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.deactivateMentor(user, mentorId);
  }

  @Get(':mentorId/credentials')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Pragma', 'no-cache')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Retrieve stored login credentials for a mentor (Admin only)' })
  getCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.getMentorCredentials(user, mentorId);
  }

  @Post(':mentorId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Archive a mentor account while preserving history (Admin only)' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.archiveMentor(user, mentorId);
  }

  @Post(':mentorId/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Restore an archived mentor account (Admin only)' })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.restoreMentor(user, mentorId);
  }

  @Delete(':mentorId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Permanently delete a mentor profile and user account (Admin only)' })
  deleteMentor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.deleteMentor(user, mentorId);
  }

  @Post(':mentorId/assignments')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Assign or reassign one or more students to a mentor (Admin only; preserves Curator assignments)',
  })
  assignStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
    @Body() dto: AssignStudentsToMentorDto,
  ) {
    return this.mentorsService.assignStudents(user, mentorId, dto);
  }

  @Delete(':mentorId/assignments/:studentId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Remove a student from a mentor while preserving history and Curator assignments (Admin only)',
  })
  unassignStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto?: UnassignStudentFromMentorDto,
  ) {
    return this.mentorsService.unassignStudent(
      user,
      mentorId,
      studentId,
      dto?.reason,
    );
  }

  @Get(':mentorId/students')
  @Roles(UserRole.ADMIN, UserRole.MENTOR)
  @ApiOperation({
    summary: 'List assigned students for a mentor (Admin or self Mentor; Mentors see active assignments only)',
  })
  getAssignedStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
    @Query() query: ListMentorStudentsQueryDto,
  ) {
    return this.mentorsService.getAssignedStudents(user, mentorId, query);
  }

  @Get(':mentorId/workload')
  @Roles(UserRole.ADMIN, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get mentor workload utilization and assigned student progress breakdown (Admin or self Mentor)',
  })
  getWorkload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('mentorId', ParseUUIDPipe) mentorId: string,
  ) {
    return this.mentorsService.getWorkload(user, mentorId);
  }
}
