import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { StudentScopeParam } from '../../common/decorators/student-scope.decorator';
import { StudentOwnershipGuard } from '../../common/guards/student-ownership.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { SubmissionsService } from './submissions.service';

@ApiTags('Submissions')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('submissions')
export class SubmissionsController {
  constructor(private readonly submissionsService: SubmissionsService) {}

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'List preserved submission attempts for a student (guard + service ownership enforced)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.submissionsService.findByStudent(user, studentId);
  }
}
