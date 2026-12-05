import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { ResourcesService } from './resources.service';

@ApiTags('Resources')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@Controller('resources')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List study resources visible to the current user' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.resourcesService.findVisible(user, query.includeArchived);
  }

  @Get('categories')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List active resource categories' })
  findCategories() {
    return this.resourcesService.findCategories();
  }
}
