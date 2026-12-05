import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly storageService: StorageService,
  ) {}

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    return this.prisma.document.findMany({
      where: { studentId, archivedAt: null },
      orderBy: { uploadedAt: 'desc' },
    });
  }

  /**
   * Generates a short-lived private S3 presigned download URL strictly after
   * server-side document ownership verification. Files are never public.
   */
  async getPrivateDownloadUrl(actor: AuthenticatedUser, documentId: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
    });

    if (!doc) {
      throw new NotFoundException(`Document "${documentId}" not found.`);
    }

    if (doc.studentId) {
      await this.ownershipService.assertCanReadStudent(actor, doc.studentId);
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'You do not have permission to download this document.',
      );
    }

    const presigned = await this.storageService.getPresignedDownloadUrl(
      doc.storageKey,
    );

    return {
      documentId: doc.id,
      fileName: doc.originalFileName,
      mimeType: doc.mimeType,
      ...presigned,
    };
  }
}
