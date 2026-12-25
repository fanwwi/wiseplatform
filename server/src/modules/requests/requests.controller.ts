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
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  CreateStudentRequestCategoryDto,
  CreateStudentRequestDto,
  ListStudentRequestCategoriesQueryDto,
  ListStudentRequestsQueryDto,
  ReassignStudentRequestDto,
  ResubmitStudentRequestDto,
  ReviewStudentRequestDto,
  UpdateStudentRequestCategoryDto,
} from './dto/requests.dto';
import { RequestsService } from './requests.service';

@ApiTags('Student Requests')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('requests')
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  // ===========================================================================
  // CATEGORIES
  // ===========================================================================

  @Get('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List student request categories (database-driven)' })
  @ApiResponse({ status: 200, description: 'Categories returned' })
  listCategories(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentRequestCategoriesQueryDto,
  ) {
    return this.requestsService.listCategories(user, query);
  }

  @Post('categories')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a student request category (Admin only)' })
  @ApiResponse({ status: 201, description: 'Category created' })
  createCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudentRequestCategoryDto,
  ) {
    return this.requestsService.createCategory(user, dto);
  }

  @Patch('categories/:categoryId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'categoryId', description: 'StudentRequestCategory UUID' })
  @ApiOperation({ summary: 'Edit or toggle active state of a student request category (Admin only)' })
  @ApiResponse({ status: 200, description: 'Category updated' })
  updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateStudentRequestCategoryDto,
  ) {
    return this.requestsService.updateCategory(user, categoryId, dto);
  }

  @Delete('categories/:categoryId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'categoryId', description: 'StudentRequestCategory UUID' })
  @ApiOperation({ summary: 'Delete an unused student request category (Admin only)' })
  @ApiResponse({ status: 200, description: 'Category deleted' })
  @ApiResponse({ status: 409, description: 'Category has linked requests' })
  deleteCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.requestsService.deleteCategory(user, categoryId);
  }

  // ===========================================================================
  // REQUESTS
  // ===========================================================================

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List role-scoped student requests with category, status, date, and student filters',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentRequestsQueryDto,
  ) {
    return this.requestsService.findAll(user, query);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Create a link-only student request with a required category and optional deadline',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudentRequestDto,
  ) {
    return this.requestsService.create(user, dto);
  }

  @Post(':requestId/resubmit')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({
    summary: 'Update and resubmit a link-only student request after revision feedback',
  })
  resubmit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ResubmitStudentRequestDto,
  ) {
    return this.requestsService.resubmit(user, requestId, dto);
  }

  @Post(':requestId/review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({ summary: 'Approve or request revision on a student request (Admin & Primary Curator)' })
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ReviewStudentRequestDto,
  ) {
    return this.requestsService.review(user, requestId, dto);
  }

  @Patch(':requestId/reassign')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({
    summary:
      'Reassign a Student Request to a specific Curator or Mentor (Admin only; keeps single source of truth)',
  })
  reassign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ReassignStudentRequestDto,
  ) {
    return this.requestsService.reassign(user, requestId, dto);
  }

  @Delete(':requestId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({ summary: 'Soft-archive a student request' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.requestsService.archive(user, requestId);
  }
}
