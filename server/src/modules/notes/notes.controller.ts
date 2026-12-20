import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
import { CreateCuratorNoteDto } from './dto/create-curator-note.dto';
import { NotesService } from './notes.service';

@ApiTags('Notes')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden — hidden from Students; Secondary Curators are read-only' })
@Controller('notes')
export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  @Get('students/:studentId/shared')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'List shared curator notes visible to the student and staff (excludes admin-only notes for non-admins)',
  })
  findSharedByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.notesService.findSharedByStudent(user, studentId);
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'staff-read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'List internal staff notes for a student (Admin-only notes hidden from Curators; all hidden from Students)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.notesService.findByStudent(user, studentId);
  }

  @Post('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @StudentScopeParam('studentId', 'staff-write')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'Create an internal staff note (Admin or active Primary Curator only; Secondary Curator read-only)',
  })
  createForStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateCuratorNoteDto,
  ) {
    return this.notesService.createForStudent(user, studentId, dto);
  }
}
