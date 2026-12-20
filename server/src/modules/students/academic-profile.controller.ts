import {
  Body,
  Controller,
  Delete,
  Get,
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
import { AcademicProfileService } from './academic-profile.service';
import {
  CreateAcademicRecordDto,
  CreateSchoolDto,
  CreateStudentActivityDto,
  CreateTestScoreDto,
  UpdateAcademicProfileDto,
  UpdateAcademicRecordDto,
  UpdateSchoolDto,
  UpdateStudentActivityDto,
  UpdateTestScoreDto,
} from './dto/academic-profile.dto';

@ApiTags('Academic Profiles')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('students/:studentId/academic')
export class AcademicProfileController {
  constructor(
    private readonly academicProfileService: AcademicProfileService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({
    summary: 'Get full academic profile (GPA, schools, records with history, test scores, activities & honors)',
  })
  @ApiResponse({ status: 200, description: 'Full academic profile returned' })
  @ApiResponse({ status: 403, description: 'Forbidden — insufficient ownership/role permissions' })
  @ApiResponse({ status: 404, description: 'Student profile not found' })
  getFullProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.academicProfileService.getFullAcademicProfile(user, studentId);
  }

  @Patch()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiParam({ name: 'studentId', description: 'StudentProfile UUID' })
  @ApiOperation({
    summary: 'Update academic summary, GPA, grading scale, and headline test scores (Admin, Primary Curator, or Self Student)',
  })
  @ApiResponse({ status: 200, description: 'Academic profile updated' })
  @ApiResponse({ status: 403, description: 'Forbidden — Secondary Curators have read-only access' })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: UpdateAcademicProfileDto,
  ) {
    return this.academicProfileService.updateAcademicProfile(
      user,
      studentId,
      dto,
    );
  }

  // --- Schools ---

  @Post('schools')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Add a current or previous school to school history' })
  @ApiResponse({ status: 201, description: 'School created' })
  addSchool(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateSchoolDto,
  ) {
    return this.academicProfileService.addSchool(user, studentId, dto);
  }

  @Patch('schools/:schoolId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Update a school record' })
  @ApiResponse({ status: 200, description: 'School updated' })
  updateSchool(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('schoolId', ParseUUIDPipe) schoolId: string,
    @Body() dto: UpdateSchoolDto,
  ) {
    return this.academicProfileService.updateSchool(
      user,
      studentId,
      schoolId,
      dto,
    );
  }

  @Delete('schools/:schoolId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Soft-archive a school from active view while preserving history' })
  @ApiResponse({ status: 200, description: 'School archived' })
  archiveSchool(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('schoolId', ParseUUIDPipe) schoolId: string,
  ) {
    return this.academicProfileService.archiveSchool(user, studentId, schoolId);
  }

  // --- Academic Records ---

  @Post('records')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Add an academic term record (Students cannot set verificationStatus)',
  })
  @ApiResponse({ status: 201, description: 'Academic record created' })
  @ApiResponse({ status: 403, description: 'Forbidden — students cannot verify records' })
  addRecord(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateAcademicRecordDto,
  ) {
    return this.academicProfileService.addAcademicRecord(user, studentId, dto);
  }

  @Patch('records/:recordId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Update an academic record while preserving a historical snapshot of previous values',
  })
  @ApiResponse({ status: 200, description: 'Academic record updated with snapshot archived' })
  updateRecord(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Body() dto: UpdateAcademicRecordDto,
  ) {
    return this.academicProfileService.updateAcademicRecord(
      user,
      studentId,
      recordId,
      dto,
    );
  }

  @Get('records/:recordId/history')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'View preserved historical snapshots of an academic record' })
  @ApiResponse({ status: 200, description: 'Academic record history returned' })
  getRecordHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
  ) {
    return this.academicProfileService.getAcademicRecordHistory(
      user,
      studentId,
      recordId,
    );
  }

  @Delete('records/:recordId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Soft-archive an academic record' })
  @ApiResponse({ status: 200, description: 'Academic record archived' })
  archiveRecord(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
  ) {
    return this.academicProfileService.archiveAcademicRecord(
      user,
      studentId,
      recordId,
    );
  }

  // --- Test Scores ---

  @Post('test-scores')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Add a standardized test score (SAT, ACT, IELTS, TOEFL, AP, IB, Duolingo, etc.) with score validation',
  })
  @ApiResponse({ status: 201, description: 'Test score created' })
  @ApiResponse({ status: 400, description: 'Invalid exam score range' })
  addTestScore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateTestScoreDto,
  ) {
    return this.academicProfileService.addTestScore(user, studentId, dto);
  }

  @Patch('test-scores/:testScoreId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Update a standardized test score' })
  @ApiResponse({ status: 200, description: 'Test score updated' })
  updateTestScore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('testScoreId', ParseUUIDPipe) testScoreId: string,
    @Body() dto: UpdateTestScoreDto,
  ) {
    return this.academicProfileService.updateTestScore(
      user,
      studentId,
      testScoreId,
      dto,
    );
  }

  @Delete('test-scores/:testScoreId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Soft-archive a standardized test score' })
  @ApiResponse({ status: 200, description: 'Test score archived' })
  archiveTestScore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('testScoreId', ParseUUIDPipe) testScoreId: string,
  ) {
    return this.academicProfileService.archiveTestScore(
      user,
      studentId,
      testScoreId,
    );
  }

  // --- Extracurricular Activities, Honors & Awards ---

  @Post('activities')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Add an extracurricular activity, honor, award, research, or project' })
  @ApiResponse({ status: 201, description: 'Activity created' })
  addActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateStudentActivityDto,
  ) {
    return this.academicProfileService.addActivity(user, studentId, dto);
  }

  @Patch('activities/:activityId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Update an activity, honor, or achievement' })
  @ApiResponse({ status: 200, description: 'Activity updated' })
  updateActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Body() dto: UpdateStudentActivityDto,
  ) {
    return this.academicProfileService.updateActivity(
      user,
      studentId,
      activityId,
      dto,
    );
  }

  @Delete('activities/:activityId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'write-or-self')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({ summary: 'Soft-archive an activity, honor, or achievement' })
  @ApiResponse({ status: 200, description: 'Activity archived' })
  archiveActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('activityId', ParseUUIDPipe) activityId: string,
  ) {
    return this.academicProfileService.archiveActivity(
      user,
      studentId,
      activityId,
    );
  }
}
