import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import * as fs from 'fs';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { StudentScopeParam } from '../../common/decorators/student-scope.decorator';
import { StudentOwnershipGuard } from '../../common/guards/student-ownership.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { sanitizeContentDispositionFilename } from '../../common/utils/file-validation.util';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { DocumentsService } from './documents.service';
import {
  CreateDocumentDto,
  CreateDocumentLinkDto,
  ListDocumentsQueryDto,
  MAX_DOCUMENT_SIZE_BYTES,
  PresignUploadDto,
  UpdateDocumentDto,
  UploadDocumentDto,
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Inspect private object storage readiness and upload constraints',
  })
  getStorageStatus() {
    return this.documentsService.getStorageStatus();
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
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
  @Header('Cache-Control', 'private, no-store')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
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

  @Post('upload')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload a real binary file directly (private disk or S3) and create a verified document record',
  })
  uploadFile(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile()
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    @Body()
    body: UploadDocumentDto,
  ) {
    return this.documentsService.uploadBinaryDocument(user, file, body || {});
  }

  @Post('presign-upload')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Generate a short-lived private S3 presigned upload URL (ownership & MIME enforced)',
  })
  presignUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PresignUploadDto,
  ) {
    return this.documentsService.presignUpload(user, dto);
  }

  @Post('links')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR)
  @ApiOperation({
    summary:
      'Add an external HTTPS document link (e.g., Google Docs, Drive, Sheets, Notion) to a student profile',
  })
  createLink(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDocumentLinkDto,
  ) {
    return this.documentsService.createLink(user, dto);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Register a new document record after upload or as metadata',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDocumentDto,
  ) {
    return this.documentsService.create(user, dto);
  }

  @Get(':documentId/download')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Stream private document binary file directly after server-side ownership verification (supports disposition=inline for safe in-browser preview)',
  })
  async downloadBinary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Query('disposition') disposition: string | undefined,
    @Res() res: Response,
  ) {
    const requestedDisposition =
      disposition?.toLowerCase() === 'inline' ? 'inline' : 'attachment';
    const result = await this.documentsService.getDownloadStreamOrRedirect(
      user,
      documentId,
      requestedDisposition,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (result.mode === 'redirect') {
      res.redirect(result.url);
      return;
    }
    const safeHeaderName = encodeURIComponent(result.fileName);
    const asciiFallbackName = sanitizeContentDispositionFilename(result.fileName);
    const responseDisposition =
      result.disposition === 'inline' ? 'inline' : 'attachment';
    const baseMime = result.mimeType || 'application/octet-stream';
    const contentTypeHeader =
      responseDisposition === 'inline' &&
      (baseMime === 'text/plain' || baseMime === 'text/csv')
        ? `${baseMime}; charset=utf-8`
        : baseMime;
    res.setHeader('Content-Type', contentTypeHeader);
    res.setHeader(
      'Content-Disposition',
      `${responseDisposition}; filename="${asciiFallbackName}"; filename*=UTF-8''${safeHeaderName}`,
    );
    if (responseDisposition === 'inline') {
      res.removeHeader('X-Download-Options');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self' blob:; script-src 'none'; object-src 'self' blob:; style-src 'unsafe-inline'; frame-ancestors 'none'",
      );
    }
    if (result.mode === 'buffer') {
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
      return;
    }
    const stream = fs.createReadStream(result.filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Failed to stream document file.' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  }

  @Get(':documentId/download-url')
  @Header('Cache-Control', 'private, no-store')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Generate a short-lived private S3 presigned download/view URL (ownership enforced)',
  })
  getPrivateDownloadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Query('disposition') disposition?: string,
  ) {
    const requestedDisposition =
      disposition?.toLowerCase() === 'inline' ? 'inline' : 'attachment';
    return this.documentsService.getPrivateDownloadUrl(
      user,
      documentId,
      requestedDisposition,
    );
  }

  @Post(':documentId/replace-file')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Re-upload/replace the binary file for an existing document record without losing metadata',
  })
  replaceFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @UploadedFile()
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ) {
    return this.documentsService.replaceBinaryFile(user, documentId, file);
  }

  @Patch(':documentId')
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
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
  @Roles(UserRole.ADMIN, UserRole.CURATOR, UserRole.MENTOR, UserRole.STUDENT)
  @ApiOperation({ summary: 'Soft-archive a document' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.documentsService.archive(user, documentId);
  }
}
