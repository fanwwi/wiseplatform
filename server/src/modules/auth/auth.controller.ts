import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request, Response } from 'express';
import { AllowPendingCurator } from '../../common/decorators/allow-pending-curator.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from './auth.constants';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  UpdateMyPreferencesDto,
} from './dto/auth-actions.dto';
import { LoginDto } from './dto/login.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate with email and password (issues HttpOnly JWT cookies)',
  })
  @ApiResponse({ status: 200, description: 'Authenticated successfully' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, tokens } = await this.authService.login(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    this.authService.setAuthCookies(res, tokens);
    return { user };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate refresh token from HttpOnly cookie and issue fresh access token',
  })
  @ApiResponse({ status: 200, description: 'Tokens rotated successfully' })
  @ApiResponse({ status: 401, description: 'Refresh token invalid, expired, or reused' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefreshToken = req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN];
    const { user, tokens } = await this.authService.refreshTokens(
      rawRefreshToken,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
    );

    this.authService.setAuthCookies(res, tokens);
    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @AllowPendingCurator()
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiOperation({ summary: 'Revoke refresh token session(s) and clear auth cookies' })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefreshToken = req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN];
    await this.authService.logout(rawRefreshToken, user.id);
    this.authService.clearAuthCookies(res);
    return {
      message:
        'Logged out successfully. Refresh tokens revoked; short-lived access tokens remain valid until expiration.',
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @AllowPendingCurator()
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiOperation({
    summary:
      'Change current user password, revoke prior refresh token families, and rotate session cookies',
  })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { tokens } = await this.authService.changePassword(user.id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.authService.setAuthCookies(res, tokens);
    return { message: 'Password updated successfully.' };
  }

  @Get('me')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @AllowPendingCurator()
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiOperation({ summary: 'Get the currently authenticated user profile' })
  @ApiResponse({ status: 200, description: 'Authenticated user profile' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getCurrentUserProfile(user.id);
  }

  @Patch('me/preferences')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @AllowPendingCurator()
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiOperation({ summary: 'Update current user language (EN/RU) and timezone preferences (TZ §3.3)' })
  async updateMyPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMyPreferencesDto,
  ) {
    return this.authService.updateMyPreferences(user.id, dto);
  }
}
