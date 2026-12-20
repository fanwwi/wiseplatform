import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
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
import { PresenceService } from './presence.service';

@ApiTags('Presence')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@Controller('presence')
export class PresenceController {
  constructor(private readonly presenceService: PresenceService) {}

  @Post('heartbeat')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Record active user presence heartbeat (throttled DB sync + Redis TTL)',
  })
  @ApiResponse({ status: 200, description: 'Presence heartbeat recorded' })
  heartbeat(@CurrentUser() user: AuthenticatedUser) {
    return this.presenceService.recordHeartbeat(user.id);
  }

  @Post('offline')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @AllowPendingCurator()
  @ApiOperation({ summary: 'Explicitly mark current user offline on logout/unload' })
  async offline(@CurrentUser() user: AuthenticatedUser) {
    await this.presenceService.markOffline(user.id);
    return { ok: true };
  }

  @Get('students')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Get online/last-seen presence for authorized students (Admin: all; Curator: assigned only)',
  })
  getStudentsPresence(@CurrentUser() user: AuthenticatedUser) {
    return this.presenceService.getAuthorizedStudentsPresence(user);
  }

  @Get('curators')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Get online/last-seen presence for curators (Admin only)',
  })
  getCuratorsPresence(@CurrentUser() user: AuthenticatedUser) {
    return this.presenceService.getAuthorizedCuratorsPresence(user);
  }
}
