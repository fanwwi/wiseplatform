import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  GoogleOAuthCallbackQueryDto,
  UpdateCalendarSyncSettingsDto,
} from './dto/google-calendar.dto';
import { GoogleCalendarService } from './google-calendar.service';

@ApiTags('Google Calendar Integration')
@Controller('integrations/google-calendar')
export class GoogleCalendarController {
  constructor(private readonly calendarService: GoogleCalendarService) {}

  @Get('status')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get Google Calendar connection status (no tokens returned)' })
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.getConnectionStatus(user);
  }

  @Get('connect')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Get Google OAuth 2.0 consent URL with signed CSRF state' })
  connect(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.buildConnectUrl(user);
  }

  @Get('callback')
  @Public()
  @ApiOperation({ summary: 'Google OAuth 2.0 callback handler' })
  @ApiResponse({ status: 302, description: 'Redirects back to WISE Meetings page' })
  async callback(
    @Query() query: GoogleOAuthCallbackQueryDto,
    @Res() res: Response,
  ) {
    const { redirectUrl } = await this.calendarService.handleOAuthCallback(query);
    return res.redirect(302, redirectUrl);
  }

  @Patch('settings')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Enable or pause Google Calendar event synchronization' })
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCalendarSyncSettingsDto,
  ) {
    return this.calendarService.updateSettings(user, dto.syncEnabled ?? true);
  }

  @Post('sync')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Manually synchronize WISE events to Google Calendar' })
  sync(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.syncUserEvents(user);
  }

  @Delete('disconnect')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Revoke and remove Google Calendar connection' })
  disconnect(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.disconnect(user);
  }
}
