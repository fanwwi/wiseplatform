import {
  BadRequestException,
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
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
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
  BulkStaffModuleAccessDto,
  CreateLearningModuleDto,
  CreateLearningStageDto,
  CreateVideoLessonDto,
  CreateVideoSubtitleDto,
  LearningReportsQueryDto,
  ListModulesQueryDto,
  ListSubtitlesQueryDto,
  ReorderLearningItemsDto,
  RequestVideoPlaybackDto,
  SetStaffMemberModuleAccessDto,
  SetStudentLearningAccessDto,
  SubmitQuizAttemptDto,
  UpdateGroupLearningAccessDto,
  UpdateLearningModuleDto,
  UpdateLearningStageDto,
  UpdateStaffLearningAccessDto,
  UpdateVideoLessonDto,
  UpdateVideoSubtitleDto,
  UploadVideoSubtitleDto,
  UpsertLessonQuizDto,
  WatchLessonProgressDto,
} from './dto/learning.dto';
import { MAX_SUBTITLE_BYTES } from './subtitles.util';
import { LearningService } from './learning.service';

@ApiTags('Learning LMS')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@Controller('learning')
export class LearningController {
  constructor(private readonly learningService: LearningService) {}

  @Get('modules')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List curriculum modules, stages, lessons, access config, and sequential unlock state',
  })
  getModules(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListModulesQueryDto,
  ) {
    return this.learningService.getCurriculum(user, query);
  }

  @Get('modules/:moduleId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get single module details (enforces module access control for students)',
  })
  getModule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ) {
    return this.learningService.getModuleById(user, moduleId);
  }

  @Get('modules/:moduleId/stages')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List stages inside a module (enforces module access control for students)',
  })
  getModuleStages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ) {
    return this.learningService.getModuleStages(user, moduleId);
  }

  @Get('my-progress')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Get authenticated student lesson and quiz progress' })
  getMyProgress(@CurrentUser() user: AuthenticatedUser) {
    return this.learningService.getMyProgress(user);
  }

  @Get('my-staff-access')
  @Header('Cache-Control', 'no-store, private')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Get authorized Learning Library modules for the authenticated Curator, Mentor, or Admin dashboard',
  })
  getMyStaffAccess(@CurrentUser() user: AuthenticatedUser) {
    return this.learningService.getMyStaffLearningAccess(user);
  }

  @Get('reports')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get student lesson completion and quiz performance reports',
  })
  getReports(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: LearningReportsQueryDto,
  ) {
    return this.learningService.getReports(user, query);
  }

  @Get('lessons/:lessonId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get single lesson and quiz details (enforces sequential unlock for students)',
  })
  getLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ) {
    return this.learningService.getLessonById(user, lessonId);
  }

  @Post('lessons/:lessonId/playback')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store, private')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Authorize video playback and issue a short-lived signed playback session (never returns permanent original video URLs to students)',
  })
  requestVideoPlayback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: RequestVideoPlaybackDto,
    @Req() req: { headers?: Record<string, string | string[] | undefined> },
  ) {
    const rawOrigin = req?.headers?.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin ?? null;
    return this.learningService.requestVideoPlayback(user, lessonId, dto, origin);
  }

  @Get('lessons/:lessonId/subtitles')
  @Header('Cache-Control', 'no-store, private')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authorized subtitle tracks for a video lesson (or specific video part)',
  })
  listLessonSubtitles(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Query() query: ListSubtitlesQueryDto,
  ) {
    return this.learningService.listLessonSubtitles(user, lessonId, query);
  }

  @Get('lessons/:lessonId/subtitles/:subtitleId')
  @Header('Cache-Control', 'no-store, private')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get a single authorized subtitle track including WebVTT content',
  })
  getLessonSubtitle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('subtitleId', ParseUUIDPipe) subtitleId: string,
  ) {
    return this.learningService.getLessonSubtitleById(user, lessonId, subtitleId);
  }

  @Post('lessons/:lessonId/subtitles')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Add a subtitle track (SRT or VTT content) to a video lesson',
  })
  createLessonSubtitle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: CreateVideoSubtitleDto,
  ) {
    return this.learningService.createLessonSubtitle(user, lessonId, dto);
  }

  @Post('lessons/:lessonId/subtitles/upload')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SUBTITLE_BYTES },
    }),
  )
  @ApiOperation({
    summary: 'Upload an .srt or .vtt subtitle file for a video lesson',
  })
  uploadLessonSubtitle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body() dto: UploadVideoSubtitleDto,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Please attach a valid .srt or .vtt subtitle file.');
    }
    return this.learningService.uploadLessonSubtitle(user, lessonId, file, dto);
  }

  @Patch('lessons/:lessonId/subtitles/:subtitleId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Edit an existing subtitle track content, language, or default flag',
  })
  updateLessonSubtitle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('subtitleId', ParseUUIDPipe) subtitleId: string,
    @Body() dto: UpdateVideoSubtitleDto,
  ) {
    return this.learningService.updateLessonSubtitle(user, lessonId, subtitleId, dto);
  }

  @Put('lessons/:lessonId/subtitles/:subtitleId/replace')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SUBTITLE_BYTES },
    }),
  )
  @ApiOperation({
    summary: 'Replace an existing subtitle track with a new uploaded .srt or .vtt file',
  })
  replaceLessonSubtitle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('subtitleId', ParseUUIDPipe) subtitleId: string,
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body() dto: UpdateVideoSubtitleDto,
  ) {
    return this.learningService.replaceLessonSubtitle(
      user,
      lessonId,
      subtitleId,
      file,
      dto,
    );
  }

  @Delete('lessons/:lessonId/subtitles/:subtitleId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Remove a subtitle track from a video lesson',
  })
  deleteLessonSubtitle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('subtitleId', ParseUUIDPipe) subtitleId: string,
  ) {
    return this.learningService.deleteLessonSubtitle(user, lessonId, subtitleId);
  }

  @Post('modules')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create a learning module' })
  createModule(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLearningModuleDto,
  ) {
    return this.learningService.createModule(user, dto);
  }

  @Patch('modules/reorder')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Reorder learning modules' })
  reorderModules(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReorderLearningItemsDto,
  ) {
    return this.learningService.reorderModules(user, dto);
  }

  @Patch('modules/:moduleId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Update or archive a learning module' })
  updateModule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: UpdateLearningModuleDto,
  ) {
    return this.learningService.updateModule(user, moduleId, dto);
  }

  @Post('modules/:moduleId/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Restore an archived learning module with all stages, lessons, and progress intact' })
  restoreModule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ) {
    return this.learningService.restoreModule(user, moduleId);
  }

  @Get('modules/:moduleId/delete-impact')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Preview related records that will be permanently deleted if a module is deleted' })
  getModuleDeleteImpact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ) {
    return this.learningService.getModuleDeleteImpact(user, moduleId);
  }

  @Delete('modules/:moduleId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Permanently delete a learning module and its related stages, lessons, quizzes, progress, and access rules (Admin only)' })
  deleteModule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ) {
    return this.learningService.deleteModule(user, moduleId);
  }

  @Post('stages')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create a learning stage inside a module' })
  createStage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLearningStageDto,
  ) {
    return this.learningService.createStage(user, dto);
  }

  @Patch('modules/:moduleId/stages/reorder')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Reorder stages inside a module' })
  reorderStages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: ReorderLearningItemsDto,
  ) {
    return this.learningService.reorderStages(user, moduleId, dto);
  }

  @Patch('stages/:stageId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Update or archive a learning stage' })
  updateStage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: UpdateLearningStageDto,
  ) {
    return this.learningService.updateStage(user, stageId, dto);
  }

  @Post('lessons')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create a video lesson using an external URL only' })
  createLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateVideoLessonDto,
  ) {
    return this.learningService.createLesson(user, dto);
  }

  @Patch('stages/:stageId/lessons/reorder')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Reorder lessons inside a stage' })
  reorderLessons(
    @CurrentUser() user: AuthenticatedUser,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: ReorderLearningItemsDto,
  ) {
    return this.learningService.reorderLessons(user, stageId, dto);
  }

  @Patch('lessons/:lessonId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Update, activate, or archive a video lesson' })
  updateLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpdateVideoLessonDto,
  ) {
    return this.learningService.updateLesson(user, lessonId, dto);
  }

  @Put('lessons/:lessonId/quiz')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create or update the quiz and questions for a lesson' })
  upsertQuiz(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpsertLessonQuizDto,
  ) {
    return this.learningService.upsertLessonQuiz(user, lessonId, dto);
  }

  @Post('lessons/:lessonId/progress')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Record student video watch progress or mark completed' })
  recordProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: WatchLessonProgressDto,
  ) {
    return this.learningService.recordLessonProgress(user, lessonId, dto);
  }

  @Post('quizzes/:quizId/attempt')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Submit a quiz attempt and unlock next lesson on pass' })
  submitQuizAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Body() dto: SubmitQuizAttemptDto,
  ) {
    return this.learningService.submitQuizAttempt(user, quizId, dto);
  }

  @Post('students/:studentId/quizzes/:quizId/reset-attempts')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Reset quiz attempt count for a student' })
  resetAttempts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('quizId', ParseUUIDPipe) quizId: string,
  ) {
    return this.learningService.resetStudentQuizAttempts(user, studentId, quizId);
  }

  @Get('students/:studentId/access')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Get synchronized student learning access overview (groups, modules, and video lessons with access sources)',
  })
  getStudentLearningAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.learningService.getStudentLearningAccess(user, studentId);
  }

  @Put('students/:studentId/modules/:moduleId/access')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Set individual module access override (ALLOW, DENY, or INHERIT) for a student',
  })
  setStudentModuleAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: SetStudentLearningAccessDto,
  ) {
    return this.learningService.setStudentModuleAccess(
      user,
      studentId,
      moduleId,
      dto,
    );
  }

  @Put('students/:studentId/lessons/:lessonId/access')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Set individual video lesson access override (ALLOW, DENY, or INHERIT) for a student',
  })
  setStudentLessonAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: SetStudentLearningAccessDto,
  ) {
    return this.learningService.setStudentLessonAccess(
      user,
      studentId,
      lessonId,
      dto,
    );
  }

  @Get('groups/:groupId/access')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Get modules and video lessons assigned to a student group',
  })
  getGroupLearningAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    return this.learningService.getGroupLearningAccess(user, groupId);
  }

  @Put('groups/:groupId/access')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Synchronize module and video lesson access rules for a student group',
  })
  updateGroupLearningAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: UpdateGroupLearningAccessDto,
  ) {
    return this.learningService.updateGroupLearningAccess(user, groupId, dto);
  }

  @Get('staff-access')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Get all active Curators, Mentors, and Learning Library hierarchy with current staff access grants (Admin only)',
  })
  getStaffLearningAccessOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.learningService.getStaffLearningAccessOverview(user);
  }

  @Put('modules/:moduleId/staff-access')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Grant or revoke Curator and Mentor access to an entire learning module (Admin only)',
  })
  updateModuleStaffAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: UpdateStaffLearningAccessDto,
  ) {
    return this.learningService.updateModuleStaffAccess(user, moduleId, dto);
  }

  @Put('stages/:stageId/staff-access')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Grant or revoke Curator and Mentor access to a specific learning stage (Admin only)',
  })
  updateStageStaffAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: UpdateStaffLearningAccessDto,
  ) {
    return this.learningService.updateStageStaffAccess(user, stageId, dto);
  }

  @Put('lessons/:lessonId/staff-access')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Grant or revoke Curator and Mentor access to a specific video lesson (Admin only)',
  })
  updateLessonStaffAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpdateStaffLearningAccessDto,
  ) {
    return this.learningService.updateLessonStaffAccess(user, lessonId, dto);
  }

  @Put('staff/:userId/modules')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Set the complete list of learning modules accessible to a specific Curator or Mentor (Admin only)',
  })
  setStaffMemberModuleAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SetStaffMemberModuleAccessDto,
  ) {
    return this.learningService.setStaffMemberModuleAccess(user, userId, dto);
  }

  @Put('staff-access/bulk')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Bulk set, grant, or revoke multiple learning modules for one or multiple Curators and Mentors (Admin only)',
  })
  bulkUpdateStaffModuleAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BulkStaffModuleAccessDto,
  ) {
    return this.learningService.bulkUpdateStaffModuleAccess(user, dto);
  }
}
