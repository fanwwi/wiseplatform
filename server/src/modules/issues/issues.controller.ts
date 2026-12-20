import {
  Body,
  Controller,
  Delete,
  Get,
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
import {
  CreateIssueDto,
  ListIssuesQueryDto,
  UpdateIssueDto,
} from './dto/issues.dto';
import { IssuesService } from './issues.service';

@ApiTags('Issues')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden — strictly hidden from Students' })
@Controller('issues')
export class IssuesController {
  constructor(private readonly issuesService: IssuesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'List staff-only student issues with pagination and summary counts',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListIssuesQueryDto,
  ) {
    return this.issuesService.findAll(user, query);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Log a factual student issue incident (Admin or active Primary Curator only)',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateIssueDto,
  ) {
    return this.issuesService.create(user, dto);
  }

  @Get('students/:studentId/shared')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'staff-read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'List student issues visible strictly to Admin and assigned Curators',
  })
  findSharedByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.issuesService.findSharedByStudent(user, studentId);
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'staff-read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary:
      'List staff-only student issues & history (never accessible to Student role)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.issuesService.findByStudent(user, studentId);
  }

  @Patch(':issueId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Update issue status/severity/resolution and preserve audit history (Admin or Primary Curator)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('issueId', ParseUUIDPipe) issueId: string,
    @Body() dto: UpdateIssueDto,
  ) {
    return this.issuesService.update(user, issueId, dto);
  }

  @Delete(':issueId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Soft-archive a student issue' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('issueId', ParseUUIDPipe) issueId: string,
  ) {
    return this.issuesService.archive(user, issueId);
  }
}
