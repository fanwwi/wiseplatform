import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  ConnectGoogleCalendarQueryDto,
  DisconnectGoogleCalendarQueryDto,
  GoogleOAuthCallbackQueryDto,
  UpdateCalendarSyncSettingsDto,
} from './dto/google-calendar.dto';
import { GoogleCalendarService } from './google-calendar.service';

@ApiTags('Google Calendar Integration')
@Controller('integrations/google-calendar')
export class GoogleCalendarController {
  constructor(private readonly calendarService: GoogleCalendarService) {}

  @Get('status')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get Google Calendar connection status, category settings, student sync scope, and native reminder preferences (no tokens returned)',
  })
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.getConnectionStatus(user);
  }

  @Get('eligible-students')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'List students authorized for this staff member to optionally synchronize into Google Calendar',
  })
  getEligibleStudents(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.getEligibleStudentsForCalendar(user);
  }

  @Get('connect')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get Google OAuth 2.0 consent URL with signed CSRF state and login_hint for current user',
  })
  connect(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query?: ConnectGoogleCalendarQueryDto,
    @Req() req?: Request,
  ) {
    const rawOrigin =
      (typeof req?.headers?.origin === 'string' && req.headers.origin) ||
      (typeof req?.headers?.referer === 'string' && req.headers.referer) ||
      undefined;
    return this.calendarService.buildConnectUrl(
      user,
      rawOrigin,
      query?.returnPath,
    );
  }

  @Get('callback')
  @Public()
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  )
  @ApiOperation({ summary: 'Google OAuth 2.0 callback handler' })
  @ApiResponse({
    status: 302,
    description: 'Redirects back to allowlisted WISE page with connection status',
  })
  async callback(
    @Query() query: GoogleOAuthCallbackQueryDto,
    @Res() res: Response,
  ) {
    const { redirectUrl } = await this.calendarService.handleOAuthCallback(query);
    return res.redirect(302, redirectUrl);
  }

  @Patch('settings')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Update automatic sync toggle, role-allowed categories, and native Google Calendar reminder preferences',
  })
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCalendarSyncSettingsDto,
  ) {
    return this.calendarService.updateSettings(user, dto);
  }

  @Post('sync')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Manually reconcile and synchronize all authorized WISE events for the current user',
  })
  sync(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.syncUserEvents(user);
  }

  @Delete('disconnect')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Vary', 'Cookie, Authorization')
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Revoke and disconnect Google Calendar (preserves existing events by default unless removeSyncedEvents=true)',
  })
  disconnect(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query?: DisconnectGoogleCalendarQueryDto,
  ) {
    return this.calendarService.disconnect(user, fetch, {
      removeSyncedEvents: Boolean(query?.removeSyncedEvents),
    });
  }
}
