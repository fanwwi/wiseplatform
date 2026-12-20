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
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  ActivateAdmissionCycleDto,
  CreateAdmissionCycleDto,
  CreateUniversityDto,
  CreateUniversityProgramDto,
  ListUniversitiesQueryDto,
  UpdateAdmissionCycleDto,
  UpdateUniversityDto,
  UpdateUniversityProgramDto,
} from './dto/universities.dto';
import { UniversitiesService } from './universities.service';

@ApiTags('Universities & Admission Cycles')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('universities')
export class UniversitiesController {
  constructor(private readonly universitiesService: UniversitiesService) {}

  // --- Admission Cycles ---

  @Get('cycles')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List admission cycles' })
  @ApiResponse({ status: 200, description: 'Admission cycles returned' })
  listCycles(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    const includeArchived =
      user.role === UserRole.ADMIN ? query.includeArchived : false;
    return this.universitiesService.listAdmissionCycles(includeArchived);
  }

  @Post('cycles')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a new admission cycle (Admin only)' })
  @ApiResponse({ status: 201, description: 'Admission cycle created' })
  @ApiResponse({ status: 409, description: 'Admission cycle name already exists' })
  createCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAdmissionCycleDto,
  ) {
    return this.universitiesService.createAdmissionCycle(user, dto);
  }

  @Patch('cycles/:cycleId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'cycleId', description: 'AdmissionCycle UUID' })
  @ApiOperation({ summary: 'Update an admission cycle (Admin only)' })
  @ApiResponse({ status: 200, description: 'Admission cycle updated' })
  updateCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
    @Body() dto: UpdateAdmissionCycleDto,
  ) {
    return this.universitiesService.updateAdmissionCycle(user, cycleId, dto);
  }

  @Post('cycles/:cycleId/activate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'cycleId', description: 'AdmissionCycle UUID' })
  @ApiOperation({ summary: 'Activate an admission cycle and optionally set as platform default (Admin only)' })
  activateCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
    @Body() dto: ActivateAdmissionCycleDto,
  ) {
    return this.universitiesService.activateAdmissionCycle(user, cycleId, dto?.setAsDefault);
  }

  @Post('cycles/:cycleId/deactivate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'cycleId', description: 'AdmissionCycle UUID' })
  @ApiOperation({ summary: 'Deactivate (close) an admission cycle without reassigning historical records (Admin only)' })
  deactivateCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.universitiesService.deactivateAdmissionCycle(user, cycleId);
  }

  @Post('cycles/:cycleId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'cycleId', description: 'AdmissionCycle UUID' })
  @ApiOperation({ summary: 'Archive an admission cycle (Admin only)' })
  @ApiResponse({ status: 200, description: 'Admission cycle archived' })
  archiveCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.universitiesService.archiveAdmissionCycle(user, cycleId);
  }

  @Post('cycles/:cycleId/restore')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'cycleId', description: 'AdmissionCycle UUID' })
  @ApiOperation({ summary: 'Restore an archived admission cycle (Admin only)' })
  restoreCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.universitiesService.restoreAdmissionCycle(user, cycleId);
  }

  @Delete('cycles/:cycleId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'cycleId', description: 'AdmissionCycle UUID' })
  @ApiOperation({ summary: 'Delete an unused admission cycle safely (Admin only)' })
  deleteCycle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.universitiesService.deleteAdmissionCycle(user, cycleId);
  }

  // --- University Catalog ---

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Search, filter, sort, and paginate the shared university catalog',
  })
  @ApiResponse({ status: 200, description: 'Paginated universities returned' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListUniversitiesQueryDto,
  ) {
    return this.universitiesService.findAll(user, query);
  }

  @Post('custom')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Add or reuse a custom university entry in the shared catalog (Admin, Curator, Student)',
  })
  @ApiResponse({ status: 201, description: 'University created or existing entry returned' })
  createCustom(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUniversityDto,
  ) {
    return this.universitiesService.findOrCreateCustomUniversity(user, dto);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Create a university in the shared catalog (Admin only; prevents duplicate name+country)',
  })
  @ApiResponse({ status: 201, description: 'University created' })
  @ApiResponse({ status: 409, description: 'University already exists for this country' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUniversityDto,
  ) {
    return this.universitiesService.createUniversity(user, dto);
  }

  @Get(':universityId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiParam({ name: 'universityId', description: 'University UUID' })
  @ApiOperation({ summary: 'Get university details and active programs' })
  @ApiResponse({ status: 200, description: 'University returned' })
  @ApiResponse({ status: 404, description: 'University not found' })
  findOne(@Param('universityId', ParseUUIDPipe) universityId: string) {
    return this.universitiesService.findOneById(universityId);
  }

  @Patch(':universityId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'universityId', description: 'University UUID' })
  @ApiOperation({ summary: 'Update university catalog details and admission requirements (Admin only)' })
  @ApiResponse({ status: 200, description: 'University updated' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('universityId', ParseUUIDPipe) universityId: string,
    @Body() dto: UpdateUniversityDto,
  ) {
    return this.universitiesService.updateUniversity(user, universityId, dto);
  }

  @Post(':universityId/archive')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'universityId', description: 'University UUID' })
  @ApiOperation({ summary: 'Soft-archive a university from the catalog (Admin only)' })
  @ApiResponse({ status: 200, description: 'University archived' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('universityId', ParseUUIDPipe) universityId: string,
  ) {
    return this.universitiesService.archiveUniversity(user, universityId);
  }

  // --- Programs ---

  @Post(':universityId/programs')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'universityId', description: 'University UUID' })
  @ApiOperation({ summary: 'Add a program/major to a university (Admin only)' })
  @ApiResponse({ status: 201, description: 'Program created' })
  @ApiResponse({ status: 409, description: 'Program already exists for this university' })
  addProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Param('universityId', ParseUUIDPipe) universityId: string,
    @Body() dto: CreateUniversityProgramDto,
  ) {
    return this.universitiesService.addProgram(user, universityId, dto);
  }

  @Patch(':universityId/programs/:programId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'universityId', description: 'University UUID' })
  @ApiParam({ name: 'programId', description: 'UniversityProgram UUID' })
  @ApiOperation({ summary: 'Update a university program (Admin only)' })
  @ApiResponse({ status: 200, description: 'Program updated' })
  updateProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Param('universityId', ParseUUIDPipe) universityId: string,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: UpdateUniversityProgramDto,
  ) {
    return this.universitiesService.updateProgram(
      user,
      universityId,
      programId,
      dto,
    );
  }

  @Delete(':universityId/programs/:programId')
  @Roles(UserRole.ADMIN)
  @ApiParam({ name: 'universityId', description: 'University UUID' })
  @ApiParam({ name: 'programId', description: 'UniversityProgram UUID' })
  @ApiOperation({ summary: 'Soft-archive a university program (Admin only)' })
  @ApiResponse({ status: 200, description: 'Program archived' })
  archiveProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Param('universityId', ParseUUIDPipe) universityId: string,
    @Param('programId', ParseUUIDPipe) programId: string,
  ) {
    return this.universitiesService.archiveProgram(
      user,
      universityId,
      programId,
    );
  }
}
