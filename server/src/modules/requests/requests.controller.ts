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
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import {
  CreateStudentRequestDto,
  ListStudentRequestsQueryDto,
  ResubmitStudentRequestDto,
  ReviewStudentRequestDto,
} from './dto/requests.dto';
import { RequestsService } from './requests.service';

@ApiTags('Student Requests')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('requests')
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'List role-scoped student requests to curator' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentRequestsQueryDto,
  ) {
    return this.requestsService.findAll(user, query);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Create a student request (with optional deadline & document attachments)' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudentRequestDto,
  ) {
    return this.requestsService.create(user, dto);
  }

  @Post(':requestId/resubmit')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({ summary: 'Update and resubmit a student request after revision feedback' })
  resubmit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ResubmitStudentRequestDto,
  ) {
    return this.requestsService.resubmit(user, requestId, dto);
  }

  @Post(':requestId/review')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CURATOR)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({ summary: 'Approve or request revision on a student request (Admin & Primary Curator)' })
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ReviewStudentRequestDto,
  ) {
    return this.requestsService.review(user, requestId, dto);
  }

  @Delete(':requestId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiParam({ name: 'requestId', description: 'StudentRequest UUID' })
  @ApiOperation({ summary: 'Soft-archive a student request' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.requestsService.archive(user, requestId);
  }
}
