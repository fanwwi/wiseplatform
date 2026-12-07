import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { ActivateInvitationDto } from './dto/activate-invitation.dto';
import { CreateStudentInvitationDto } from './dto/create-invitation.dto';
import { VerifyInvitationQueryDto } from './dto/verify-invitation-query.dto';
import { InvitationsService } from './invitations.service';

@ApiTags('Invitations')
@Controller()
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post('students/:studentId/invitations')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiOperation({
    summary:
      'Create and email a secure student activation invitation (Admin or active Primary Curator)',
  })
  @ApiResponse({ status: 201, description: 'Invitation created and dispatched' })
  createForStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateStudentInvitationDto,
  ) {
    return this.invitationsService.createAndSendInvitation(
      user,
      studentId,
      dto.expiresInHours,
    );
  }

  @Get('students/:studentId/invitations')
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
  @ApiOperation({
    summary:
      'List invitation history for a student (Admin or assigned Curator; never exposes token hashes)',
  })
  listForStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.invitationsService.listForStudent(studentId, user);
  }

  @Public()
  @Get('invitations/verify')
  @ApiOperation({
    summary: 'Verify a student invitation token before setting password',
  })
  @ApiResponse({ status: 200, description: 'Invitation token is valid' })
  @ApiResponse({ status: 400, description: 'Invalid, revoked, or already used token' })
  @ApiResponse({ status: 410, description: 'Invitation token has expired' })
  verify(@Query() query: VerifyInvitationQueryDto) {
    return this.invitationsService.verifyToken(query.token);
  }

  @Public()
  @Post('invitations/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set password and activate student account using single-use invitation token',
  })
  @ApiResponse({ status: 200, description: 'Student account activated' })
  @ApiResponse({ status: 400, description: 'Invalid, revoked, or already used token' })
  @ApiResponse({ status: 410, description: 'Invitation token has expired' })
  activate(@Body() dto: ActivateInvitationDto, @Req() req: Request) {
    return this.invitationsService.activateAccount(dto, {
      ipAddress: req.ip,
    });
  }
}
