import { Body, Controller, Get, Patch } from '@nestjs/common';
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
import { UpdateSystemSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiResponse({ status: 403, description: 'Forbidden — Admin only' })
  @ApiOperation({
    summary:
      'Get platform settings, admission cycles, groups, categories, and safe runtime status (Admin only)',
  })
  getSystemSettings() {
    return this.settingsService.getSystemSettings();
  }

  @Patch()
  @Roles(UserRole.ADMIN)
  @ApiResponse({ status: 403, description: 'Forbidden — Admin only' })
  @ApiOperation({ summary: 'Update singleton platform settings (Admin only)' })
  updateSystemSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateSystemSettingsDto,
  ) {
    return this.settingsService.updateSystemSettings(user, dto);
  }

  @Get('reference')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get role-scoped reference data (cycles, groups, categories)',
  })
  getReferenceData(@CurrentUser() user: AuthenticatedUser) {
    return this.settingsService.getReferenceData(user);
  }
}
