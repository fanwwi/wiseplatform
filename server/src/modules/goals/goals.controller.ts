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
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { StudentOwnershipGuard } from '../../common/guards/student-ownership.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  AttachMilestoneAssignmentsDto,
  CreateGoalDto,
  CreateMilestoneDto,
  ListGoalsQueryDto,
  ReviewGoalDto,
  ReviewMilestoneDto,
  SubmitGoalForReviewDto,
  SubmitMilestoneDto,
  UpdateGoalDto,
  UpdateMilestoneDto,
  UpdateStudentGoalProgressDto,
} from './dto/goals.dto';
import { GoalsService } from './goals.service';

@ApiTags('Goals & Milestones')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('goals')
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List role-scoped goals & plans with pagination, curator/stage/status filters, and sorting',
  })
  @ApiResponse({ status: 200, description: 'Paginated goals returned' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListGoalsQueryDto,
  ) {
    return this.goalsService.findAll(user, query);
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({
    summary: 'List student goals, milestones, and weighted confirmed progress',
  })
  @ApiResponse({ status: 200, description: 'Goals list and weightedProgressPercent returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  findStudentGoals(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: PaginationQueryDto,
  ) {
    const includeArchived =
      user.role === UserRole.ADMIN ? query.includeArchived : false;
    return this.goalsService.findStudentGoalsWithProgress(
      user,
      studentId,
      includeArchived,
    );
  }

  @Post('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'write')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({
    summary: 'Create a weighted goal (with optional milestones) for a student (Admin & Primary Curator only)',
  })
  @ApiResponse({ status: 201, description: 'Goal created and weighted progress recalculated' })
  @ApiResponse({ status: 403, description: 'Forbidden — Secondary Curators and Students cannot create goals' })
  createGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateGoalDto,
  ) {
    return this.goalsService.createGoal(user, studentId, dto);
  }

  @Get(':goalId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({ summary: 'Get goal details with milestones and curator feedback' })
  @ApiResponse({ status: 200, description: 'Goal returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Goal not found' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
  ) {
    return this.goalsService.findOneGoal(user, goalId);
  }

  @Patch(':goalId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({
    summary: 'Edit goal details, weight, priority, or target date; increments planVersion and logs history (Admin & Primary Curator only)',
  })
  @ApiResponse({ status: 200, description: 'Goal updated and weighted progress recalculated' })
  @ApiResponse({ status: 403, description: 'Forbidden — Secondary Curators are read-only' })
  updateGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() dto: UpdateGoalDto,
  ) {
    return this.goalsService.updateGoal(user, goalId, dto);
  }

  @Post(':goalId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({
    summary: 'Soft-archive a goal and recalculate student weighted progress (Admin & Primary Curator only)',
  })
  @ApiResponse({ status: 200, description: 'Goal archived' })
  archiveGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
  ) {
    return this.goalsService.archiveGoal(user, goalId);
  }

  @Patch(':goalId/student-progress')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({
    summary: 'Update draft progress percentage and student note (does NOT self-approve goal)',
  })
  @ApiResponse({ status: 200, description: 'Student draft progress updated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  updateStudentProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() dto: UpdateStudentGoalProgressDto,
  ) {
    return this.goalsService.updateStudentProgress(user, goalId, dto);
  }

  @Post(':goalId/submit-review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({
    summary: 'Submit goal for curator review (transitions status to READY_FOR_REVIEW without self-confirming)',
  })
  @ApiResponse({ status: 200, description: 'Goal submitted for review' })
  submitForReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() dto: SubmitGoalForReviewDto,
  ) {
    return this.goalsService.submitForReview(user, goalId, dto);
  }

  @Post(':goalId/review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({
    summary: 'Approve completed goal or request revision with feedback (Admin & Primary Curator only)',
  })
  @ApiResponse({ status: 200, description: 'Goal review recorded and weighted progress recalculated' })
  @ApiResponse({ status: 403, description: 'Forbidden — Students and Secondary Curators cannot approve goals' })
  reviewGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() dto: ReviewGoalDto,
  ) {
    return this.goalsService.reviewGoal(user, goalId, dto);
  }

  @Get(':goalId/history')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({ summary: 'Get goal change history and plan version audit trail' })
  @ApiResponse({ status: 200, description: 'Goal history returned' })
  getGoalHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
  ) {
    return this.goalsService.getGoalHistory(user, goalId);
  }

  // --- Milestones ---

  @Post(':goalId/milestones')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiOperation({ summary: 'Add a milestone to a goal (Admin & Primary Curator only)' })
  @ApiResponse({ status: 201, description: 'Milestone created' })
  addMilestone(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() dto: CreateMilestoneDto,
  ) {
    return this.goalsService.addMilestone(user, goalId, dto);
  }

  @Get(':goalId/milestones/:milestoneId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Get milestone details with assignments, checklist, resources, feedback, and review history' })
  @ApiResponse({ status: 200, description: 'Milestone detail returned' })
  findMilestoneDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
  ) {
    return this.goalsService.findMilestoneDetail(user, goalId, milestoneId);
  }

  @Patch(':goalId/milestones/:milestoneId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Update milestone details, links, documents, or completion status' })
  @ApiResponse({ status: 200, description: 'Milestone updated' })
  updateMilestone(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: UpdateMilestoneDto,
  ) {
    return this.goalsService.updateMilestone(user, goalId, milestoneId, dto);
  }

  @Post(':goalId/milestones/:milestoneId/submit')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Submit a milestone for curator review and notify assigned curator' })
  @ApiResponse({ status: 200, description: 'Milestone submitted for review' })
  @ApiResponse({ status: 409, description: 'Already submitted or already approved' })
  submitMilestone(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: SubmitMilestoneDto,
  ) {
    return this.goalsService.submitMilestone(user, goalId, milestoneId, dto);
  }

  @Post(':goalId/milestones/:milestoneId/review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Approve, mark under review, or request revision on a milestone (Admin & Primary Curator only)' })
  @ApiResponse({ status: 200, description: 'Milestone review recorded and goal progress recalculated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 409, description: 'Already approved' })
  reviewMilestone(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: ReviewMilestoneDto,
  ) {
    return this.goalsService.reviewMilestone(user, goalId, milestoneId, dto);
  }

  @Get(':goalId/milestones/:milestoneId/reviews')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Get chronological review history for a milestone' })
  @ApiResponse({ status: 200, description: 'Milestone review history returned' })
  getMilestoneReviews(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
  ) {
    return this.goalsService.getMilestoneReviews(user, goalId, milestoneId);
  }

  @Post(':goalId/milestones/:milestoneId/assignments')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Attach existing assignments/templates or create new assignments inside a milestone' })
  @ApiResponse({ status: 200, description: 'Assignments attached/created on milestone' })
  attachMilestoneAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: AttachMilestoneAssignmentsDto,
  ) {
    return this.goalsService.attachMilestoneAssignments(user, goalId, milestoneId, dto);
  }

  @Delete(':goalId/milestones/:milestoneId/assignments/:assignmentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiParam({ name: 'assignmentId', description: 'Assignment UUID' })
  @ApiOperation({ summary: 'Detach an assignment from a milestone without deleting the assignment' })
  @ApiResponse({ status: 200, description: 'Assignment detached from milestone' })
  detachMilestoneAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.goalsService.detachMilestoneAssignment(
      user,
      goalId,
      milestoneId,
      assignmentId,
    );
  }

  @Delete(':goalId/milestones/:milestoneId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'goalId', description: 'Goal UUID' })
  @ApiParam({ name: 'milestoneId', description: 'Milestone UUID' })
  @ApiOperation({ summary: 'Soft-archive a milestone (Admin & Primary Curator only)' })
  @ApiResponse({ status: 200, description: 'Milestone archived' })
  archiveMilestone(
    @CurrentUser() user: AuthenticatedUser,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
  ) {
    return this.goalsService.archiveMilestone(user, goalId, milestoneId);
  }
}
