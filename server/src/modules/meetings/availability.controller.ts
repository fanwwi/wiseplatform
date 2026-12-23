import {
  Body,
  Controller,
  Delete,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { AvailabilityService } from './availability.service';
import {
  AdminAvailabilityOverviewQueryDto,
  CreateManualSlotDto,
  GenerateMonthlyAvailabilityDto,
  GetAvailableSlotsQueryDto,
  GetMonthlyAvailabilityQueryDto,
  ListManagedSlotsQueryDto,
  ToggleUnavailableDateDto,
  UpdateManualSlotDto,
} from './dto/availability.dto';
import { GetAvailabilityQueryDto } from './dto/meetings.dto';

@ApiTags('Meetings Availability (Manual Slots)')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('meetings/availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Get()
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get assigned Curator and/or Mentor host info and their manually published available slots',
  })
  getAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetAvailabilityQueryDto,
  ) {
    return this.availabilityService.getAvailability(user, query);
  }

  @Get('slots')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get explicitly published, unbooked, non-expired availability slots for booking',
  })
  getAvailableSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetAvailableSlotsQueryDto,
  ) {
    return this.availabilityService.getAvailableSlots(user, query);
  }

  @Get('manage')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'List all manually created slots (Available, Booked, Cancelled, Expired) for a Curator or Mentor with date & status filters',
  })
  listManagedSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListManagedSlotsQueryDto,
  ) {
    return this.availabilityService.listManagedSlots(user, query);
  }

  @Post('slots')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary: 'Manually publish a new availability slot for a specific date and time',
  })
  createSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateManualSlotDto,
  ) {
    return this.availabilityService.createSlot(user, dto);
  }

  @Patch('slots/:slotId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Edit an unbooked manual availability slot (booked slots require meeting reschedule/cancel workflow)',
  })
  updateSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: UpdateManualSlotDto,
  ) {
    return this.availabilityService.updateSlot(user, slotId, dto);
  }

  @Delete('slots/:slotId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Delete an unbooked manual availability slot (booked slots cannot be silently deleted)',
  })
  deleteSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slotId', ParseUUIDPipe) slotId: string,
  ) {
    return this.availabilityService.deleteSlot(user, slotId);
  }

  @Get('admin/overview')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Admin overview of all Curator and Mentor manual availability slots and upcoming meetings',
  })
  getAdminOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminAvailabilityOverviewQueryDto,
  ) {
    return this.availabilityService.getAdminOverview(user, query);
  }

  @Get('monthly')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Get monthly availability schedule configuration, calendar daily summary, and slots for a selected month',
  })
  getMonthlyAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetMonthlyAvailabilityQueryDto,
  ) {
    return this.availabilityService.getMonthlyAvailability(user, query);
  }

  @Post('monthly/preview')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Preview generated availability slots for a selected month before saving',
  })
  previewMonthlyAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GenerateMonthlyAvailabilityDto,
  ) {
    return this.availabilityService.previewMonthlyAvailability(user, dto);
  }

  @Post('monthly/generate')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Generate and persist availability slots for a selected month using a weekly schedule (preserves booked meetings)',
  })
  generateMonthlyAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GenerateMonthlyAvailabilityDto,
  ) {
    return this.availabilityService.generateMonthlyAvailability(user, dto);
  }

  @Post('monthly/unavailable-date')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Mark or unmark a specific date as unavailable (removes unbooked future slots on that date while keeping booked meetings intact)',
  })
  toggleMonthlyUnavailableDate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ToggleUnavailableDateDto,
  ) {
    return this.availabilityService.toggleMonthlyUnavailableDate(user, dto);
  }
}
