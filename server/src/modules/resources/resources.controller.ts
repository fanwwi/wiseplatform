import {
  Body,
  Controller,
  Delete,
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
  CreateResourceCategoryDto,
  CreateResourceDto,
  ListResourcesQueryDto,
  UpdateLessonProgressDto,
  UpdateResourceCategoryDto,
  UpdateResourceDto,
} from './dto/resources.dto';
import { ResourcesService } from './resources.service';

@ApiTags('Resources')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@Controller('resources')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List study resources visible to the current user (audience enforced)',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListResourcesQueryDto,
  ) {
    return this.resourcesService.findVisible(user, query);
  }

  @Get('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List active resource categories' })
  findCategories() {
    return this.resourcesService.findCategories();
  }

  @Post('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create a resource category (Admin & Curator)' })
  createCategory(@Body() dto: CreateResourceCategoryDto) {
    return this.resourcesService.createCategory(dto);
  }

  @Patch('categories/:categoryId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update a resource category (Admin only)' })
  updateCategory(
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateResourceCategoryDto,
  ) {
    return this.resourcesService.updateCategory(categoryId, dto);
  }

  @Delete('categories/:categoryId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Archive a resource category (Admin only)' })
  archiveCategory(@Param('categoryId', ParseUUIDPipe) categoryId: string) {
    return this.resourcesService.archiveCategory(categoryId);
  }

  @Get('bookmarks')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'List current student bookmarked resources' })
  getBookmarks(@CurrentUser() user: AuthenticatedUser) {
    return this.resourcesService.getBookmarks(user);
  }

  @Get(':resourceId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get a single resource detail' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
  ) {
    return this.resourcesService.findOne(user, resourceId);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Create a new study resource (Admin & Curator)' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateResourceDto,
  ) {
    return this.resourcesService.create(user, dto);
  }

  @Patch(':resourceId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Update a study resource' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Body() dto: UpdateResourceDto,
  ) {
    return this.resourcesService.update(user, resourceId, dto);
  }

  @Delete(':resourceId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({ summary: 'Soft-archive a study resource' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
  ) {
    return this.resourcesService.archive(user, resourceId);
  }

  @Post(':resourceId/bookmark')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Toggle bookmark on a resource for the current student' })
  toggleBookmark(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
  ) {
    return this.resourcesService.toggleBookmark(user, resourceId);
  }

  @Put(':resourceId/progress')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Update student lesson progress for a resource' })
  updateProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Body() dto: UpdateLessonProgressDto,
  ) {
    return this.resourcesService.updateLessonProgress(user, resourceId, dto);
  }
}
