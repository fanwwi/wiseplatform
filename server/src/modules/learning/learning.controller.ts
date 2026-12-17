import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import {
  CreateLearningModuleDto,
  CreateLearningStageDto,
  CreateVideoLessonDto,
  LearningReportsQueryDto,
  ListModulesQueryDto,
  ReorderLearningItemsDto,
  SubmitQuizAttemptDto,
  UpdateLearningModuleDto,
  UpdateLearningStageDto,
  UpdateVideoLessonDto,
  UpsertLessonQuizDto,
  WatchLessonProgressDto,
} from './dto/learning.dto';
import { LearningService } from './learning.service';

@ApiTags('Learning LMS')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@Controller('learning')
export class LearningController {
  constructor(private readonly learningService: LearningService) {}

  @Get('modules')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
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

  @Get('reports')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get single lesson and quiz details (enforces sequential unlock for students)',
  })
  getLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ) {
    return this.learningService.getLessonById(user, lessonId);
  }

  @Post('modules')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Create a learning module' })
  createModule(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLearningModuleDto,
  ) {
    return this.learningService.createModule(user, dto);
  }

  @Patch('modules/reorder')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Reorder learning modules' })
  reorderModules(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReorderLearningItemsDto,
  ) {
    return this.learningService.reorderModules(user, dto);
  }

  @Patch('modules/:moduleId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Update or archive a learning module' })
  updateModule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: UpdateLearningModuleDto,
  ) {
    return this.learningService.updateModule(user, moduleId, dto);
  }

  @Post('stages')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Create a learning stage inside a module' })
  createStage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLearningStageDto,
  ) {
    return this.learningService.createStage(user, dto);
  }

  @Patch('modules/:moduleId/stages/reorder')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Reorder stages inside a module' })
  reorderStages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: ReorderLearningItemsDto,
  ) {
    return this.learningService.reorderStages(user, moduleId, dto);
  }

  @Patch('stages/:stageId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Update or archive a learning stage' })
  updateStage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: UpdateLearningStageDto,
  ) {
    return this.learningService.updateStage(user, stageId, dto);
  }

  @Post('lessons')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Create a video lesson using an external URL only' })
  createLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateVideoLessonDto,
  ) {
    return this.learningService.createLesson(user, dto);
  }

  @Patch('stages/:stageId/lessons/reorder')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Reorder lessons inside a stage' })
  reorderLessons(
    @CurrentUser() user: AuthenticatedUser,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: ReorderLearningItemsDto,
  ) {
    return this.learningService.reorderLessons(user, stageId, dto);
  }

  @Patch('lessons/:lessonId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Update, activate, or archive a video lesson' })
  updateLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpdateVideoLessonDto,
  ) {
    return this.learningService.updateLesson(user, lessonId, dto);
  }

  @Put('lessons/:lessonId/quiz')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'Reset quiz attempt count for a student' })
  resetAttempts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('quizId', ParseUUIDPipe) quizId: string,
  ) {
    return this.learningService.resetStudentQuizAttempts(user, studentId, quizId);
  }
}
