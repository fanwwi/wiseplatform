import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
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
import { ArchiveCategory, ArchiveService } from './archive.service';

enum ArchiveCategoryEnum {
  students = 'students',
  curators = 'curators',
  mentors = 'mentors',
  assignments = 'assignments',
  deadlines = 'deadlines',
  goals = 'goals',
  resources = 'resources',
  groups = 'groups',
  learningModules = 'learningModules',
}

@ApiTags('Archive')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('archive')
export class ArchiveController {
  constructor(private readonly archiveService: ArchiveService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'List archived entities grouped by category (role-scoped for Curators; global for Admin)',
  })
  listArchived(@CurrentUser() user: AuthenticatedUser) {
    return this.archiveService.listArchived(user);
  }

  @Post(':category/:id/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Restore an archived item by category' })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('category', new ParseEnumPipe(ArchiveCategoryEnum))
    category: ArchiveCategory,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.archiveService.restoreItem(user, category, id);
  }

  @Delete(':category/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Permanently delete an archived item by category (Admin only)' })
  deletePermanent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('category', new ParseEnumPipe(ArchiveCategoryEnum))
    category: ArchiveCategory,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.archiveService.deleteItemPermanently(user, category, id);
  }
}
