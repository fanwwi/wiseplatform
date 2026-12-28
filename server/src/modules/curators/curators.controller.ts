import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { AllowPendingCurator } from '../../common/decorators/allow-pending-curator.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { CuratorsService } from './curators.service';
import { AssignStudentsToCuratorDto } from './dto/assign-students-to-curator.dto';
import { CreateCuratorDto } from './dto/create-curator.dto';
import {
  ListCuratorsQueryDto,
  ListCuratorStudentsQueryDto,
} from './dto/list-curators-query.dto';
import { UpdateCuratorDto } from './dto/update-curator.dto';

@ApiTags('Curators')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized — authentication required' })
@ApiResponse({ status: 403, description: 'Forbidden — insufficient role or curator ownership permissions' })
@Controller('curators')
export class CuratorsController {
  constructor(private readonly curatorsService: CuratorsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a new curator account and profile (Admin only)' })
  @ApiResponse({ status: 201, description: 'Curator created' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCuratorDto,
  ) {
    return this.curatorsService.createCurator(user, dto);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'List all curators with pagination, search, filters, sorting, and workload metrics (Admin only)',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCuratorsQueryDto,
  ) {
    return this.curatorsService.findAll(user, query);
  }

  @Post('me/activate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.CURATOR)
  @AllowPendingCurator()
  @ApiOperation({
    summary: 'Confirm and activate own PENDING curator profile (transition PENDING -> ACTIVE)',
  })
  @ApiResponse({ status: 200, description: 'Curator profile activated' })
  @ApiResponse({ status: 409, description: 'Curator profile is already active or unavailable' })
  activateMe(@CurrentUser() user: AuthenticatedUser) {
    return this.curatorsService.activateSelf(user);
  }

  @Get('me/students')
  @Roles(UserRole.CURATOR)
  @ApiOperation({
    summary: 'List students currently assigned to the authenticated Curator',
  })
  getMyStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCuratorStudentsQueryDto,
  ) {
    if (!user.curatorProfileId) {
      throw new ForbiddenException('Curator profile is not linked.');
    }
    return this.curatorsService.getAssignedStudents(
      user,
      user.curatorProfileId,
      query,
    );
  }

  @Get('me/workload')
  @Roles(UserRole.CURATOR)
  @ApiOperation({
    summary: 'Get workload and student progress analytics for the authenticated Curator',
  })
  getMyWorkload(@CurrentUser() user: AuthenticatedUser) {
    if (!user.curatorProfileId) {
      throw new ForbiddenException('Curator profile is not linked.');
    }
    return this.curatorsService.getWorkload(user, user.curatorProfileId);
  }

  @Get(':curatorId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({
    summary: 'Get detailed curator profile, active students, and workload (Admin or self Curator)',
  })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
  ) {
    return this.curatorsService.findOneById(user, curatorId);
  }

  @Patch(':curatorId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({
    summary: 'Update curator profile (Admin full access; Curator permitted self-profile fields only)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
    @Body() dto: UpdateCuratorDto,
  ) {
    return this.curatorsService.updateCurator(user, curatorId, dto);
  }

  @Get(':curatorId/credentials')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Pragma', 'no-cache')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Retrieve stored login credentials for a curator (Admin only)',
  })
  getCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
  ) {
    return this.curatorsService.getCuratorCredentials(user, curatorId);
  }

  @Post(':curatorId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Archive a curator, revoke tokens, and close active assignments while preserving history (Admin only)',
  })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
  ) {
    return this.curatorsService.archiveCurator(user, curatorId);
  }

  @Delete(':curatorId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Permanently delete a curator profile and user account (Admin only)',
  })
  deleteCurator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
  ) {
    return this.curatorsService.deleteCurator(user, curatorId);
  }

  @Post(':curatorId/assignments')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Assign one or more students to a curator as PRIMARY or SECONDARY (Admin only)',
  })
  assignStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
    @Body() dto: AssignStudentsToCuratorDto,
  ) {
    return this.curatorsService.assignStudents(user, curatorId, dto);
  }

  @Get(':curatorId/students')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({
    summary: 'List assigned students for a curator (Admin or self Curator; Curators see active assignments only)',
  })
  getAssignedStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
    @Query() query: ListCuratorStudentsQueryDto,
  ) {
    return this.curatorsService.getAssignedStudents(user, curatorId, query);
  }

  @Get(':curatorId/workload')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiOperation({
    summary: 'Get curator workload utilization and assigned student progress breakdown (Admin or self Curator)',
  })
  getWorkload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('curatorId', ParseUUIDPipe) curatorId: string,
  ) {
    return this.curatorsService.getWorkload(user, curatorId);
  }
}
