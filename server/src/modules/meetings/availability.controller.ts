import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { AvailabilityService } from './availability.service';
import {
  AdminAvailabilityOverviewQueryDto,
  CreateAvailabilityExceptionDto,
  GetAvailableSlotsQueryDto,
  PreviewAvailabilityConflictsDto,
} from './dto/availability.dto';
import {
  GetAvailabilityQueryDto,
  UpdateAvailabilityDto,
} from './dto/meetings.dto';

@ApiTags('Meetings Availability')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('meetings/availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get Curator and/or Mentor availability configuration, weekly windows, exceptions, and privacy-safe busy intervals',
  })
  getAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetAvailabilityQueryDto,
  ) {
    return this.availabilityService.getAvailability(user, query);
  }

  @Get('slots')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Compute genuinely bookable time slots for assigned Curator and/or Mentor in the requested timezone',
  })
  getAvailableSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetAvailableSlotsQueryDto,
  ) {
    return this.availabilityService.getAvailableSlots(user, query);
  }

  @Put()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Update Curator or Mentor weekly availability windows and scheduling rules (protects existing meetings)',
  })
  updateAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAvailabilityDto,
  ) {
    return this.availabilityService.updateAvailability(user, dto);
  }

  @Post('preview-conflicts')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Preview existing scheduled meetings that would conflict with proposed availability or exception changes',
  })
  previewConflicts(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PreviewAvailabilityConflictsDto,
  ) {
    return this.availabilityService.previewConflicts(user, dto);
  }

  @Post('exceptions')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Create a blocked date, holiday/day off, blocked time range, or temporary availability override',
  })
  createException(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAvailabilityExceptionDto,
  ) {
    return this.availabilityService.createException(user, dto);
  }

  @Delete('exceptions/:exceptionId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Delete an availability exception (blocked date/range or temporary availability)',
  })
  deleteException(
    @CurrentUser() user: AuthenticatedUser,
    @Param('exceptionId', ParseUUIDPipe) exceptionId: string,
    @Query('acknowledgeConflicts') acknowledgeConflicts?: string,
  ) {
    return this.availabilityService.deleteException(
      user,
      exceptionId,
      acknowledgeConflicts === 'true' || acknowledgeConflicts === '1',
    );
  }

  @Get('admin/overview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Admin overview of all Curator and Mentor schedules, blocked dates, upcoming meetings, and detected conflicts',
  })
  getAdminOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminAvailabilityOverviewQueryDto,
  ) {
    return this.availabilityService.getAdminOverview(user, query);
  }
}
