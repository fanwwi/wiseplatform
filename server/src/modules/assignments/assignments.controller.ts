import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { AssignmentsService } from './assignments.service';
import { UpdateStudentAssignmentDto } from './dto/update-student-assignment.dto';

@ApiTags('Assignments')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Get('templates')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({ summary: 'List assignment templates (Admin & Curator library)' })
  findTemplates(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    const includeArchived =
      user.role === UserRole.ADMIN ? query.includeArchived : false;
    return this.assignmentsService.findTemplates(includeArchived);
  }

  @Get('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List active assignment categories' })
  findCategories() {
    return this.assignmentsService.findCategories();
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'List individual assignments for a student (guard + service ownership enforced)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.assignmentsService.findByStudent(user, studentId);
  }

  @Patch(':assignmentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({
    summary: 'Update an individual student assignment (Admin or active Primary Curator only)',
  })
  updateAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: UpdateStudentAssignmentDto,
  ) {
    return this.assignmentsService.updateAssignment(user, assignmentId, dto);
  }
}
