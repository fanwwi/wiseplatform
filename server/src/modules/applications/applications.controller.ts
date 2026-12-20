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
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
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
import { ApplicationsService } from './applications.service';
import {
  CreateApplicationRequirementDto,
  CreateUniversityApplicationDto,
  ReviewApplicationReadinessDto,
  ReviewCollegeListDto,
  ReviewRequirementDto,
  SubmitCollegeListDto,
  SubmitRequirementDto,
  UpdateApplicationRequirementDto,
  UpdateUniversityApplicationDto,
} from './dto/applications.dto';

@ApiTags('Applications & Requirements')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({
    summary: 'List university applications, requirement checklists, and progress for a student (internalNotes hidden from Students)',
  })
  @ApiResponse({ status: 200, description: 'Student applications returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.applicationsService.findByStudent(user, studentId);
  }

  @Post('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({
    summary: 'Add a catalog university to a student application list (Admin, Primary Curator, or Student self)',
  })
  @ApiResponse({ status: 201, description: 'University application created' })
  @ApiResponse({ status: 403, description: 'Forbidden — Secondary Curators are read-only' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateUniversityApplicationDto,
  ) {
    return this.applicationsService.createApplication(user, studentId, dto);
  }

  @Get('students/:studentId/college-list-status')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({ summary: 'Get college list approval status and curator feedback for a student' })
  getCollegeListStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.applicationsService.getCollegeListStatus(user, studentId);
  }

  @Post('students/:studentId/college-list/submit')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({ summary: 'Submit student college list for Primary Curator approval' })
  submitCollegeList(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: SubmitCollegeListDto,
  ) {
    return this.applicationsService.submitCollegeList(user, studentId, dto);
  }

  @Post('students/:studentId/college-list/review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'write')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({ summary: 'Approve or request revision on student college list (Admin & Primary Curator)' })
  reviewCollegeList(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: ReviewCollegeListDto,
  ) {
    return this.applicationsService.reviewCollegeList(user, studentId, dto);
  }

  @Get(':applicationId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiOperation({ summary: 'Get application detail, requirements checklist, and completion progress' })
  @ApiResponse({ status: 200, description: 'Application returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Application not found' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
  ) {
    return this.applicationsService.findOne(user, applicationId);
  }

  @Patch(':applicationId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiOperation({
    summary: 'Update an application (Admin & Primary Curator full access; Student permitted fields only; Secondary Curator read-only)',
  })
  @ApiResponse({ status: 200, description: 'Application updated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Body() dto: UpdateUniversityApplicationDto,
  ) {
    return this.applicationsService.updateApplication(user, applicationId, dto);
  }

  @Post(':applicationId/readiness-review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiOperation({
    summary: 'Review application readiness and update internal readiness status (Admin & Primary Curator only)',
  })
  @ApiResponse({ status: 200, description: 'Application readiness updated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  reviewReadiness(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Body() dto: ReviewApplicationReadinessDto,
  ) {
    return this.applicationsService.reviewReadiness(user, applicationId, dto);
  }

  @Post(':applicationId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiOperation({ summary: 'Soft-archive a student university application (Admin, Primary Curator, or Student for unsubmitted entries)' })
  @ApiResponse({ status: 200, description: 'Application archived' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
  ) {
    return this.applicationsService.archiveApplication(user, applicationId);
  }

  // --- Per-Application Requirements & Checklist ---

  @Get(':applicationId/requirements')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiOperation({ summary: 'List application checklist requirements and completion progress' })
  @ApiResponse({ status: 200, description: 'Application requirements returned' })
  listRequirements(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
  ) {
    return this.applicationsService.listRequirements(user, applicationId);
  }

  @Post(':applicationId/requirements')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiOperation({
    summary: 'Add a requirement to an application checklist (Admin, Primary Curator, or Student self)',
  })
  @ApiResponse({ status: 201, description: 'Requirement created' })
  addRequirement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Body() dto: CreateApplicationRequirementDto,
  ) {
    return this.applicationsService.addRequirement(user, applicationId, dto);
  }

  @Patch(':applicationId/requirements/:requirementId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiParam({ name: 'requirementId', description: 'ApplicationRequirement UUID' })
  @ApiOperation({
    summary: 'Update requirement metadata or attach a document (attaching a file NEVER marks requirement COMPLETED)',
  })
  @ApiResponse({ status: 200, description: 'Requirement updated' })
  @ApiResponse({ status: 400, description: 'Cannot mark COMPLETED directly without review approval' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  updateRequirement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
    @Body() dto: UpdateApplicationRequirementDto,
  ) {
    return this.applicationsService.updateRequirement(
      user,
      applicationId,
      requirementId,
      dto,
    );
  }

  @Post(':applicationId/requirements/:requirementId/submit')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiParam({ name: 'requirementId', description: 'ApplicationRequirement UUID' })
  @ApiOperation({
    summary: 'Submit an application requirement for curator review (transitions status to SUBMITTED, reviewStatus to PENDING_REVIEW)',
  })
  @ApiResponse({ status: 200, description: 'Requirement submitted for review' })
  submitRequirement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
    @Body() dto: SubmitRequirementDto,
  ) {
    return this.applicationsService.submitRequirement(
      user,
      applicationId,
      requirementId,
      dto,
    );
  }

  @Post(':applicationId/requirements/:requirementId/review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiParam({ name: 'requirementId', description: 'ApplicationRequirement UUID' })
  @ApiOperation({
    summary: 'Review a submitted requirement with APPROVED (marks COMPLETED) or REVISION_REQUIRED + feedback (Admin & Primary Curator only)',
  })
  @ApiResponse({ status: 200, description: 'Requirement review recorded' })
  @ApiResponse({ status: 403, description: 'Forbidden — Students and Secondary Curators cannot review requirements' })
  reviewRequirement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
    @Body() dto: ReviewRequirementDto,
  ) {
    return this.applicationsService.reviewRequirement(
      user,
      applicationId,
      requirementId,
      dto,
    );
  }

  @Delete(':applicationId/requirements/:requirementId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'applicationId', description: 'UniversityApplication UUID' })
  @ApiParam({ name: 'requirementId', description: 'ApplicationRequirement UUID' })
  @ApiOperation({ summary: 'Soft-archive an application requirement (Admin, Primary Curator, or Student self)' })
  @ApiResponse({ status: 200, description: 'Requirement archived' })
  archiveRequirement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
  ) {
    return this.applicationsService.archiveRequirement(
      user,
      applicationId,
      requirementId,
    );
  }
}
