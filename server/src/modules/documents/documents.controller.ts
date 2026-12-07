import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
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
import { StudentScopeParam } from '../../common/decorators/student-scope.decorator';
import { StudentOwnershipGuard } from '../../common/guards/student-ownership.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { DocumentsService } from './documents.service';
import {
  CreateDocumentDto,
  ListDocumentsQueryDto,
  PresignUploadDto,
  UpdateDocumentDto,
} from './dto/documents.dto';

@ApiTags('Documents')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden' })
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get('storage-status')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Inspect private object storage readiness and upload constraints',
  })
  getStorageStatus() {
    return this.documentsService.getStorageStatus();
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'List role-scoped documents with pagination and filters',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDocumentsQueryDto,
  ) {
    return this.documentsService.findAll(user, query);
  }

  @Get('students/:studentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @StudentScopeParam('studentId', 'read')
  @UseGuards(StudentOwnershipGuard)
  @ApiOperation({
    summary: 'List student documents and verification status (guard + service ownership enforced)',
  })
  findByStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.documentsService.findByStudent(user, studentId);
  }

  @Post('presign-upload')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Generate a short-lived private S3 presigned upload URL (ownership & MIME enforced)',
  })
  presignUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PresignUploadDto,
  ) {
    return this.documentsService.presignUpload(user, dto);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Register a new document record after upload or as metadata',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDocumentDto,
  ) {
    return this.documentsService.create(user, dto);
  }

  @Get(':documentId/download-url')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Generate a short-lived private S3 presigned download URL (ownership enforced)',
  })
  getPrivateDownloadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.documentsService.getPrivateDownloadUrl(user, documentId);
  }

  @Patch(':documentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Update document metadata or verification status (verification restricted to Admin & Primary Curator)',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.documentsService.update(user, documentId, dto);
  }

  @Delete(':documentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Soft-archive a document' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.documentsService.archive(user, documentId);
  }
}
