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
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { StudentOwnershipGuard } from '../../common/guards/student-ownership.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { CreateSubmissionDto } from '../submissions/dto/submissions.dto';
import { SubmissionsService } from '../submissions/submissions.service';
import { AssignmentCategoriesService } from './assignment-categories.service';
import { AssignmentTemplatesService } from './assignment-templates.service';
import { AssignmentsService } from './assignments.service';
import {
  CreateAssignmentCategoryDto,
  CreateAssignmentReviewDto,
  CreateAssignmentTemplateDto,
  CreateReviewCommentDto,
  CreateStudentAssignmentDto,
  DistributeAssignmentDto,
  ListAssignmentsQueryDto,
  ListAssignmentTemplatesQueryDto,
  ReassignAssignmentReviewerDto,
  ToggleChecklistItemDto,
  UpdateAssignmentCategoryDto,
  UpdateAssignmentTemplateDto,
} from './dto/assignments.dto';
import { UpdateStudentAssignmentDto } from './dto/update-student-assignment.dto';

@ApiTags('Assignments')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('assignments')
export class AssignmentsController {
  constructor(
    private readonly assignmentsService: AssignmentsService,
    private readonly categoriesService: AssignmentCategoriesService,
    private readonly templatesService: AssignmentTemplatesService,
    private readonly submissionsService: SubmissionsService,
  ) {}

  // ===========================================================================
  // GLOBAL ROLE-SCOPED DIRECTORY
  // ===========================================================================

  @Get()
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List role-scoped assignments with pagination, filtering, sorting, and summary counts (strictly isolated per Curator/Mentor; centralized global view for Admin)',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAssignmentsQueryDto,
  ) {
    return this.assignmentsService.findAll(user, query);
  }

  @Get('student-workspace')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Personal staff Student Assignments workspace strictly scoped to the authenticated staff member (separate from Admin centralized management)',
  })
  findStudentWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAssignmentsQueryDto,
  ) {
    return this.assignmentsService.findAll(user, query, { personalOnly: true });
  }

  @Get('student-workspace/:assignmentId')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Get single assignment detail within the authenticated staff member’s personal workspace',
  })
  findStudentWorkspaceById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.findById(user, assignmentId);
  }

  // ===========================================================================
  // CATEGORIES
  // ===========================================================================

  @Get('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List assignment categories' })
  findCategories(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    const includeArchived =
      user.role === UserRole.ADMIN ? query.includeArchived : false;
    return this.categoriesService.findCategories(includeArchived);
  }

  @Post('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create an assignment category (Admin & Curator)' })
  createCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAssignmentCategoryDto,
  ) {
    return this.categoriesService.createCategory(user, dto);
  }

  @Patch('categories/:categoryId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Rename an assignment category (Admin only)' })
  updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateAssignmentCategoryDto,
  ) {
    return this.categoriesService.updateCategory(user, categoryId, dto);
  }

  @Post('categories/:categoryId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Soft-archive an assignment category (Admin only)' })
  archiveCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.categoriesService.archiveCategory(user, categoryId);
  }

  // ===========================================================================
  // TEMPLATES & VERSIONING
  // ===========================================================================

  @Get('templates')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'List assignment templates with pagination and filters (Admin & Curator)',
  })
  findTemplates(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAssignmentTemplatesQueryDto,
  ) {
    return this.templatesService.findTemplates(user, query);
  }

  @Post('templates')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Create a versioned assignment template (Admin & authorized Curator)',
  })
  createTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAssignmentTemplateDto,
  ) {
    return this.templatesService.createTemplate(user, dto);
  }

  @Get('templates/:templateId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Get assignment template detail and version history' })
  findTemplateById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.templatesService.findTemplateById(user, templateId);
  }

  @Patch('templates/:templateId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Update assignment template and append new immutable version snapshot (Admin or template creator Curator)',
  })
  updateTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() dto: UpdateAssignmentTemplateDto,
  ) {
    return this.templatesService.updateTemplate(user, templateId, dto);
  }

  @Post('templates/:templateId/duplicate')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Duplicate an assignment template from the shared bank (Admin & Curator)' })
  duplicateTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.templatesService.duplicateTemplate(user, templateId);
  }

  @Post('templates/:templateId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Soft-archive an assignment template (Admin or template creator Curator)' })
  archiveTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.templatesService.archiveTemplate(user, templateId);
  }

  @Delete('templates/:templateId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Delete/soft-archive an assignment template (Admin or template creator Curator)' })
  deleteTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.templatesService.archiveTemplate(user, templateId);
  }

  @Post('templates/:templateId/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Restore an archived assignment template (Admin only)' })
  restoreTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.templatesService.restoreTemplate(user, templateId);
  }

  // ===========================================================================
  // DISTRIBUTIONS & PER-STUDENT CREATION
  // ===========================================================================

  @Get('distributions')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'List assignment distribution batch audit history' })
  findDistributions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.assignmentsService.findDistributions(user, query.page, query.limit);
  }

  @Post('distribute/preview')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Preview distribution across Mode A (ALL), Mode B (GROUPS), or Mode C (INDIVIDUAL) with duplicate & exclusion summary',
  })
  previewDistribution(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DistributeAssignmentDto,
  ) {
    return this.assignmentsService.previewDistribution(user, dto);
  }

  @Post('distribute')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Distribute an assignment to one or multiple students or a group (Admin or Primary Curator for all targets)',
  })
  distributeAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DistributeAssignmentDto,
  ) {
    return this.assignmentsService.distributeAssignment(user, dto);
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary:
      'List individual assignments for a student with optional ownerRole/status/search filters (guard + service ownership enforced)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query?: ListAssignmentsQueryDto,
  ) {
    return this.assignmentsService.findByStudent(user, studentId, query);
  }

  @Post('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'write')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary:
      'Create a single assignment for a student (Admin or active Primary Curator only)',
  })
  createForStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateStudentAssignmentDto,
  ) {
    return this.assignmentsService.createForStudent(user, studentId, dto);
  }

  // ===========================================================================
  // SINGLE ASSIGNMENT DETAIL, MUTATIONS, HISTORY, SUBMISSIONS, REVIEWS, COMMENTS
  // ===========================================================================

  @Get(':assignmentId')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get full assignment detail with submissions, reviews, comments, and deadline history',
  })
  findById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.findById(user, assignmentId);
  }

  @Patch(':assignmentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Update an individual student assignment (Admin or owning Curator/Mentor only)',
  })
  updateAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: UpdateStudentAssignmentDto,
  ) {
    return this.assignmentsService.updateAssignment(user, assignmentId, dto);
  }

  @Patch(':assignmentId/reassign-reviewer')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Explicitly reassign the responsible reviewer of an assignment with audit logging (Admin only)',
  })
  reassignReviewer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: ReassignAssignmentReviewerDto,
  ) {
    return this.assignmentsService.reassignReviewer(user, assignmentId, dto);
  }

  @Post(':assignmentId/start')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Mark an ASSIGNED task as IN_PROGRESS (Student self, Primary Curator, or Admin; Secondary Curator blocked)',
  })
  startAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.startAssignment(user, assignmentId);
  }

  @Patch(':assignmentId/checklist/:itemId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Toggle an assignment checklist item in the database (does not auto-approve assignment or milestone)',
  })
  toggleChecklistItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: ToggleChecklistItemDto,
  ) {
    return this.assignmentsService.toggleChecklistItem(
      user,
      assignmentId,
      itemId,
      dto.isCompleted,
    );
  }

  @Post(':assignmentId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Soft-archive a student assignment (Admin or active Primary Curator only)',
  })
  archiveAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.archiveAssignment(user, assignmentId);
  }

  @Post(':assignmentId/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Restore an archived student assignment (Admin or active Primary Curator only)',
  })
  restoreAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.restoreAssignment(user, assignmentId);
  }

  @Get(':assignmentId/history')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get chronological audit history for an assignment' })
  getHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.getAssignmentHistory(user, assignmentId);
  }

  @Get(':assignmentId/submissions')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List all preserved submission attempts for an assignment',
  })
  findSubmissions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.submissionsService.findByAssignment(user, assignmentId);
  }

  @Post(':assignmentId/submissions')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Submit or resubmit work for an assignment (Assigned Student only; preserves attempt history)',
  })
  createSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: CreateSubmissionDto,
  ) {
    return this.submissionsService.createForAssignment(user, assignmentId, dto);
  }

  @Get(':assignmentId/reviews')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List preserved review history for an assignment' })
  findReviews(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.findReviews(user, assignmentId);
  }

  @Post(':assignmentId/reviews')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Submit a review decision (UNDER_REVIEW, APPROVED, REVISION_REQUIRED) with feedback (Admin or active Primary Curator only)',
  })
  createReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: CreateAssignmentReviewDto,
  ) {
    return this.assignmentsService.createReview(user, assignmentId, dto);
  }

  @Get(':assignmentId/comments')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List non-archived comments on an assignment' })
  findComments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.assignmentsService.findComments(user, assignmentId);
  }

  @Post(':assignmentId/comments')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Add a comment on an assignment/review (Admin, active Primary Curator, or self Student; Secondary Curator blocked)',
  })
  createComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: CreateReviewCommentDto,
  ) {
    return this.assignmentsService.createComment(user, assignmentId, dto);
  }

  @Delete(':assignmentId/comments/:commentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Soft-archive a review comment (author or Admin only)' })
  archiveComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.assignmentsService.archiveComment(user, assignmentId, commentId);
  }
}
