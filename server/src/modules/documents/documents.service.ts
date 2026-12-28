import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DocumentSourceType,
  DocumentType,
  Prisma,
  ResourceVisibility,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import {
  assertBufferMatchesMimeType,
  assertFilenameMatchesMimeType,
  INLINE_PREVIEWABLE_MIME_TYPES,
  MIME_BY_EXTENSION,
} from '../../common/utils/file-validation.util';
import { isSafeHttpsUrl } from '../../common/validators/safe-url.validator';
import { PrismaService } from '../../prisma/prisma.service';
import { DownloadDisposition } from '../../storage/storage.interface';
import { StorageService } from '../../storage/storage.service';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  CreateDocumentDto,
  CreateDocumentLinkDto,
  ListDocumentsQueryDto,
  MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES,
  MAX_DOCUMENT_SIZE_BYTES,
  PresignUploadDto,
  UpdateDocumentDto,
} from './dto/documents.dto';

const DOCUMENT_INCLUDE = {
  student: {
    select: {
      id: true,
      user: { select: { fullName: true, initials: true, email: true } },
    },
  },
  uploadedBy: {
    select: { id: true, fullName: true, role: true },
  },
  verifiedBy: {
    select: { id: true, fullName: true, role: true },
  },
} satisfies Prisma.DocumentInclude;

type DocumentWithRelations = Prisma.DocumentGetPayload<{
  include: typeof DOCUMENT_INCLUDE;
}>;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly storageService: StorageService,
  ) {}

  private static resolveServerPackageRoot(): string {
    let cursor = __dirname;
    for (let i = 0; i < 8; i++) {
      if (fs.existsSync(path.join(cursor, 'package.json'))) {
        return cursor;
      }
      const parent = path.dirname(cursor);
      if (parent === cursor) break;
      cursor = parent;
    }
    return process.cwd();
  }

  private readonly serverRoot = DocumentsService.resolveServerPackageRoot();

  private readonly localUploadsRoot = process.env.LOCAL_STORAGE_PATH
    ? path.resolve(process.env.LOCAL_STORAGE_PATH)
    : path.resolve(this.serverRoot, 'uploads', 'private');

  private resolveSafePathUnder(rootDir: string, relativeKey: string): string {
    const normalized = relativeKey
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.\./g, '_');
    const resolvedRoot = path.resolve(rootDir);
    const fullPath = path.resolve(resolvedRoot, normalized);
    const rootWithSep = resolvedRoot.endsWith(path.sep)
      ? resolvedRoot
      : `${resolvedRoot}${path.sep}`;
    if (!fullPath.startsWith(rootWithSep)) {
      throw new ForbiddenException('Invalid storage key path.');
    }
    return fullPath;
  }

  private resolveLocalFilePath(storageKey: string): string {
    return this.resolveSafePathUnder(this.localUploadsRoot, storageKey);
  }

  /**
   * Resolves an existing local binary file across canonical and legacy upload roots
   * so downloads work regardless of whether the server was started from `server/` or repo root,
   * and whether the key was written with a single or nested `private/` prefix.
   */
  private resolveExistingLocalFilePath(storageKey: string): string | null {
    const normalized = storageKey
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.\./g, '_');

    const candidateRoots = Array.from(
      new Set([
        this.localUploadsRoot,
        path.resolve(this.serverRoot, 'uploads', 'private'),
        path.resolve(process.cwd(), 'uploads', 'private'),
        path.resolve(process.cwd(), 'server', 'uploads', 'private'),
      ]),
    );

    const keyVariants = [normalized];
    if (normalized.startsWith('private/')) {
      keyVariants.push(normalized.slice('private/'.length));
    } else {
      keyVariants.push(`private/${normalized}`);
    }

    for (const root of candidateRoots) {
      for (const variant of keyVariants) {
        try {
          const candidate = this.resolveSafePathUnder(root, variant);
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
          }
        } catch {
          // Ignore invalid candidate paths
        }
      }
    }

    // Also check `<uploadsDir>/<normalized>` (single `private/` when key starts with `private/`)
    const parentUploadsRoots = Array.from(
      new Set([
        path.resolve(this.serverRoot, 'uploads'),
        path.resolve(process.cwd(), 'uploads'),
        path.resolve(process.cwd(), 'server', 'uploads'),
      ]),
    );
    for (const uploadsDir of parentUploadsRoots) {
      try {
        const candidate = this.resolveSafePathUnder(uploadsDir, normalized);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // Ignore invalid candidate paths
      }
    }

    return null;
  }

  getStorageStatus() {
    return {
      configured: true,
      s3Configured: this.storageService.isConfigured(),
      provider: this.storageService.isConfigured()
        ? this.storageService.getProviderName()
        : 'local',
      maxFileSizeBytes: MAX_DOCUMENT_SIZE_BYTES,
      maxAssignmentSubmissionSizeBytes: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES,
      allowedMimeTypes: [...ALLOWED_DOCUMENT_MIME_TYPES],
    };
  }

  private assertSafeMimeType(mimeType: string) {
    const normalized = mimeType.trim().toLowerCase();
    if (
      !(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(normalized)
    ) {
      throw new BadRequestException(
        `Unsupported file MIME type "${mimeType}". Allowed types: PDF, Office documents, PNG/JPEG/WEBP images, TXT, CSV, or ZIP.`,
      );
    }
    return normalized;
  }

  private serialize(
    doc: DocumentWithRelations,
    options?: { knownDbBinaryIds?: Set<string> | null },
  ) {
    const isExternalLink =
      doc.sourceType === DocumentSourceType.LINK ||
      doc.storageProvider === 'external-link';
    const isLocalStored = !isExternalLink && doc.storageProvider === 'local';
    const isS3Stored =
      !isExternalLink &&
      doc.storageProvider !== 'metadata-only' &&
      doc.storageProvider !== 'local' &&
      this.storageService.isConfigured();
    let fileMissing = false;
    if (isLocalStored && options?.knownDbBinaryIds) {
      const hasOnDisk = Boolean(this.resolveExistingLocalFilePath(doc.storageKey));
      const hasInDb = options.knownDbBinaryIds.has(doc.id);
      fileMissing = !hasOnDisk && !hasInDb;
    }
    return {
      ...doc,
      sourceType: doc.sourceType ?? DocumentSourceType.FILE,
      isExternalLink,
      externalUrl: isExternalLink ? doc.externalUrl ?? null : null,
      description: doc.description ?? null,
      category: doc.category ?? null,
      fileSizeBytes: Number(doc.fileSizeBytes),
      hasBinaryObject: (isLocalStored && !fileMissing) || isS3Stored,
      fileMissing,
      downloadUrl:
        (isLocalStored && !fileMissing) || isS3Stored
          ? `/documents/${doc.id}/download`
          : null,
    };
  }

  private async loadDbBinaryIdSet(
    docs: Array<{ id: string; storageProvider: string }>,
  ): Promise<Set<string> | null> {
    const localIds = docs
      .filter((d) => d.storageProvider === 'local')
      .map((d) => d.id);
    if (localIds.length === 0 || !this.prisma.documentBinary?.findMany) {
      return null;
    }
    try {
      const rows = await this.prisma.documentBinary.findMany({
        where: { documentId: { in: localIds } },
        select: { documentId: true },
      });
      return new Set(rows.map((r) => r.documentId));
    } catch {
      return null;
    }
  }

  async findAll(actor: AuthenticatedUser, query: ListDocumentsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.DocumentWhereInput = {
      ...(actor.role === UserRole.ADMIN && query.includeArchived
        ? {}
        : { archivedAt: null }),
    };

    if (query.documentType) where.documentType = query.documentType;
    if (query.sourceType) where.sourceType = query.sourceType;
    if (query.verificationStatus) {
      where.verificationStatus = query.verificationStatus;
    }

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { originalFileName: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
        { category: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return {
          items: [],
          meta: { page, limit, total: 0, totalPages: 0 },
          storage: this.getStorageStatus(),
        };
      }
      where.studentId = actor.studentProfileId;
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
        return {
          items: [],
          meta: { page, limit, total: 0, totalPages: 0 },
          storage: this.getStorageStatus(),
        };
      }
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
        return {
          items: [],
          meta: { page, limit, total: 0, totalPages: 0 },
          storage: this.getStorageStatus(),
        };
      }
      if (query.studentId) {
        await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        where.studentId = query.studentId;
      } else if (actor.role === UserRole.CURATOR) {
        where.student = {
          curatorAssignments: {
            some: {
              curatorId: actor.curatorProfileId!,
              isActive: true,
            },
          },
        };
      } else {
        where.student = {
          mentorAssignments: {
            some: {
              mentorId: actor.mentorProfileId!,
              isActive: true,
            },
          },
        };
      }
    } else if (query.studentId) {
      where.studentId = query.studentId;
    }

    const [items, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        include: DOCUMENT_INCLUDE,
        orderBy: { uploadedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.document.count({ where }),
    ]);

    const knownDbBinaryIds = await this.loadDbBinaryIdSet(items);

    return {
      items: items.map((item) => this.serialize(item, { knownDbBinaryIds })),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
      storage: this.getStorageStatus(),
    };
  }

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    const docs = await this.prisma.document.findMany({
      where: { studentId, archivedAt: null },
      include: DOCUMENT_INCLUDE,
      orderBy: { uploadedAt: 'desc' },
    });
    const knownDbBinaryIds = await this.loadDbBinaryIdSet(docs);
    return docs.map((doc) => this.serialize(doc, { knownDbBinaryIds }));
  }

  private async resolveTargetStudentForUpload(
    actor: AuthenticatedUser,
    studentId?: string,
  ): Promise<string | null> {
    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }
      if (studentId && studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'Students can only upload documents to their own profile.',
        );
      }
      return actor.studentProfileId;
    }

    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (!studentId) {
        throw new BadRequestException(
          'Curators and mentors must specify a studentId when uploading a document.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(actor, studentId);
      return studentId;
    }

    // ADMIN
    if (studentId) {
      await this.ownershipService.assertCanWriteStudent(actor, studentId);
      return studentId;
    }
    return null;
  }

  async presignUpload(actor: AuthenticatedUser, dto: PresignUploadDto) {
    if (dto.folder === 'requests') {
      throw new BadRequestException(
        'Direct file uploads are not supported for student requests. Please share documents using a link.',
      );
    }
    if (
      dto.folder === 'submissions' &&
      dto.fileSizeBytes > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES
    ) {
      throw new BadRequestException(
        'Assignment submission files must not exceed 5 MB.',
      );
    }
    const mimeType = this.assertSafeMimeType(dto.mimeType);
    assertFilenameMatchesMimeType(dto.fileName, mimeType);
    const resolvedStudentId = await this.resolveTargetStudentForUpload(
      actor,
      dto.studentId,
    );

    if (!this.storageService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Private object storage (S3/R2) is not configured in this environment. Configure STORAGE_BUCKET, STORAGE_ACCESS_KEY, and STORAGE_SECRET_KEY to enable direct file uploads.',
      );
    }

    const folder = dto.folder === 'submissions' ? 'submissions' : 'documents';
    const sanitizedName = dto.fileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const storageKey = resolvedStudentId
      ? this.storageService.buildPrivateStudentObjectKey(
          resolvedStudentId,
          folder,
          dto.fileName,
        )
      : `private/resources/${randomUUID()}-${sanitizedName}`;

    const presigned = await this.storageService.getPresignedUploadUrl(
      storageKey,
      mimeType,
      dto.fileSizeBytes,
    );

    return {
      storageKey,
      provider: this.storageService.getProviderName(),
      mimeType,
      ...presigned,
    };
  }

  async create(actor: AuthenticatedUser, dto: CreateDocumentDto) {
    const mimeType = this.assertSafeMimeType(dto.mimeType);
    assertFilenameMatchesMimeType(dto.originalFileName, mimeType);
    const resolvedStudentId = await this.resolveTargetStudentForUpload(
      actor,
      dto.studentId,
    );

    const hasStorage = this.storageService.isConfigured() && Boolean(dto.storageKey);
    const sanitizedName = dto.originalFileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    const rawKey = dto.storageKey?.trim();
    if (rawKey) {
      if (rawKey.includes('..') || rawKey.startsWith('/')) {
        throw new BadRequestException('Invalid storage key.');
      }
      if (resolvedStudentId) {
        const validPrefixes = [
          `private/students/${resolvedStudentId}/`,
          `metadata/students/${resolvedStudentId}/`,
        ];
        if (!validPrefixes.some((p) => rawKey.startsWith(p))) {
          throw new BadRequestException(
            'Storage key must be scoped to the target student private prefix.',
          );
        }
      } else {
        const validResourcePrefixes = ['private/resources/', 'metadata/resources/'];
        if (!validResourcePrefixes.some((p) => rawKey.startsWith(p))) {
          throw new BadRequestException(
            'Storage key must be scoped to the private resources prefix.',
          );
        }
      }
    }

    const isSubmissionKey = Boolean(rawKey && rawKey.includes('/submissions/'));
    const effectiveMaxBytes = isSubmissionKey
      ? MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES
      : MAX_DOCUMENT_SIZE_BYTES;
    if (dto.fileSizeBytes > effectiveMaxBytes) {
      throw new BadRequestException(
        isSubmissionKey
          ? 'Assignment submission files must not exceed 5 MB.'
          : `File exceeds maximum allowed size (${Math.round(effectiveMaxBytes / (1024 * 1024))} MB).`,
      );
    }

    let verifiedFileSizeBytes = dto.fileSizeBytes;
    if (hasStorage && rawKey) {
      const head = await this.storageService.headObject(rawKey);
      if (!head.exists) {
        throw new BadRequestException(
          'Uploaded object was not found in private storage for the supplied storageKey.',
        );
      }
      if (
        typeof head.contentLength !== 'number' ||
        head.contentLength <= 0 ||
        head.contentLength > effectiveMaxBytes
      ) {
        await this.storageService.deleteObject(rawKey).catch(() => undefined);
        throw new BadRequestException(
          isSubmissionKey
            ? 'Assignment submission files must not exceed 5 MB.'
            : 'Uploaded object size is invalid or exceeds maximum permitted size.',
        );
      }
      if (head.contentType) {
        const normalizedHeadMime = head.contentType.split(';')[0].trim().toLowerCase();
        if (
          normalizedHeadMime &&
          normalizedHeadMime !== 'application/octet-stream' &&
          normalizedHeadMime !== mimeType
        ) {
          await this.storageService.deleteObject(rawKey).catch(() => undefined);
          throw new BadRequestException(
            `Uploaded object Content-Type "${normalizedHeadMime}" does not match declared MIME type "${mimeType}".`,
          );
        }
      }
      const prefixMaxBytes =
        mimeType === 'text/plain' || mimeType === 'text/csv'
          ? Math.min(head.contentLength, 1024 * 1024)
          : Math.min(head.contentLength, 65536);
      if (
        (mimeType === 'text/plain' || mimeType === 'text/csv') &&
        head.contentLength > 1024 * 1024
      ) {
        await this.storageService.deleteObject(rawKey).catch(() => undefined);
        throw new BadRequestException(
          'Text and CSV uploads must not exceed 1 MB.',
        );
      }
      const prefixBytes = await this.storageService.getObjectPrefixBytes(
        rawKey,
        prefixMaxBytes,
      );
      if (!prefixBytes || prefixBytes.length === 0) {
        await this.storageService.deleteObject(rawKey).catch(() => undefined);
        throw new BadRequestException(
          'Unable to verify uploaded file signature in private storage.',
        );
      }
      try {
        assertBufferMatchesMimeType(prefixBytes, mimeType);
      } catch (err) {
        await this.storageService.deleteObject(rawKey).catch(() => undefined);
        throw err;
      }
      verifiedFileSizeBytes = head.contentLength;
    }

    const storageKey =
      rawKey ||
      (resolvedStudentId
        ? `metadata/students/${resolvedStudentId}/${randomUUID()}-${sanitizedName}`
        : `metadata/resources/${randomUUID()}-${sanitizedName}`);

    const created = await this.prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          studentId: resolvedStudentId,
          uploadedById: actor.id,
          title: dto.title,
          description: dto.description?.trim() || null,
          category: dto.category?.trim() || null,
          sourceType: DocumentSourceType.FILE,
          documentType: dto.documentType ?? DocumentType.OTHER,
          verificationStatus:
            actor.role === UserRole.ADMIN
              ? VerificationStatus.VERIFIED
              : VerificationStatus.PENDING,
          verifiedById: actor.role === UserRole.ADMIN ? actor.id : null,
          verifiedAt: actor.role === UserRole.ADMIN ? new Date() : null,
          originalFileName: dto.originalFileName,
          mimeType,
          fileSizeBytes: BigInt(verifiedFileSizeBytes),
          storageProvider: hasStorage
            ? this.storageService.getProviderName()
            : 'metadata-only',
          storageKey,
          checksumSha256: dto.checksumSha256 ?? null,
        },
        include: DOCUMENT_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: resolvedStudentId,
          category: 'document',
          actionType: 'DOCUMENT_CREATED',
          actionDescription: `Document "${doc.title}" (${doc.originalFileName}) registered.`,
          entityType: 'Document',
          entityId: doc.id,
          metadata: {
            documentType: doc.documentType,
            storageProvider: doc.storageProvider,
            fileSizeBytes: verifiedFileSizeBytes,
          },
        },
      });

      return doc;
    });

    return this.serialize(created);
  }

  async createLink(actor: AuthenticatedUser, dto: CreateDocumentLinkDto) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Only Administrators, Curators, and Mentors can add external document links.',
      );
    }

    const rawUrl = dto.externalUrl.trim();
    if (!isSafeHttpsUrl(rawUrl)) {
      throw new BadRequestException(
        'External document link must be a valid public https:// URL without unsafe schemes or embedded credentials.',
      );
    }

    const resolvedStudentId = await this.resolveTargetStudentForUpload(
      actor,
      dto.studentId,
    );
    if (!resolvedStudentId) {
      throw new BadRequestException('studentId is required for student document links.');
    }

    let externalUrl: string;
    let hostname = 'external-link';
    try {
      const parsed = new URL(rawUrl);
      externalUrl = parsed.toString();
      hostname = parsed.hostname || 'external-link';
    } catch {
      throw new BadRequestException('Invalid external URL.');
    }

    const storageKey = `link/students/${resolvedStudentId}/${randomUUID()}`;
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          studentId: resolvedStudentId,
          uploadedById: actor.id,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          category: dto.category?.trim() || null,
          sourceType: DocumentSourceType.LINK,
          externalUrl,
          documentType: dto.documentType ?? DocumentType.OTHER,
          verificationStatus: VerificationStatus.VERIFIED,
          verifiedById: actor.id,
          verifiedAt: now,
          originalFileName: hostname.slice(0, 200),
          mimeType: 'text/uri-list',
          fileSizeBytes: BigInt(0),
          storageProvider: 'external-link',
          storageKey,
        },
        include: DOCUMENT_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: resolvedStudentId,
          category: 'document',
          actionType: 'DOCUMENT_LINK_CREATED',
          actionDescription: `External document link "${doc.title}" (${hostname}) added.`,
          entityType: 'Document',
          entityId: doc.id,
          metadata: {
            sourceType: DocumentSourceType.LINK,
            documentType: doc.documentType,
            category: doc.category,
            hostname,
          },
        },
      });

      return doc;
    });

    return this.serialize(created);
  }

  async update(
    actor: AuthenticatedUser,
    documentId: string,
    dto: UpdateDocumentDto,
  ) {
    const existing = await this.prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
      include: {
        uploadedBy: { select: { id: true, role: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException(`Document "${documentId}" not found.`);
    }

    if (actor.role === UserRole.STUDENT) {
      if (
        !actor.studentProfileId ||
        existing.studentId !== actor.studentProfileId
      ) {
        throw new ForbiddenException(
          'You do not have permission to update this document.',
        );
      }
      if (
        existing.uploadedById !== actor.id ||
        existing.sourceType === DocumentSourceType.LINK
      ) {
        throw new ForbiddenException(
          'Students cannot modify staff-managed documents or external links.',
        );
      }
      if (dto.verificationStatus !== undefined) {
        throw new ForbiddenException(
          'Students cannot change document verification status.',
        );
      }
      if (existing.verificationStatus === VerificationStatus.VERIFIED) {
        throw new ForbiddenException(
          'Verified documents cannot be modified by students.',
        );
      }
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (!existing.studentId) {
        throw new ForbiddenException(
          'Only administrators can modify shared resource documents.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(
        actor,
        existing.studentId,
      );
      const creatorRole = existing.uploadedBy?.role;
      const isEditingNonVerificationFields =
        dto.title !== undefined ||
        dto.description !== undefined ||
        dto.category !== undefined ||
        dto.externalUrl !== undefined ||
        dto.documentType !== undefined;
      if (
        isEditingNonVerificationFields &&
        existing.uploadedById !== actor.id &&
        creatorRole &&
        creatorRole !== UserRole.STUDENT &&
        creatorRole !== actor.role
      ) {
        throw new ForbiddenException(
          `You cannot modify documents or links created by ${creatorRole.toLowerCase()} staff.`,
        );
      }
    }

    if (dto.externalUrl !== undefined) {
      if (existing.sourceType !== DocumentSourceType.LINK) {
        throw new BadRequestException(
          'externalUrl can only be updated on external link documents.',
        );
      }
      if (!isSafeHttpsUrl(dto.externalUrl)) {
        throw new BadRequestException(
          'External document link must be a valid public https:// URL.',
        );
      }
    }

    if (
      dto.verificationStatus !== undefined &&
      existing.verificationStatus === VerificationStatus.VERIFIED
    ) {
      throw new ConflictException(
        'This document has already been verified and cannot be verified or changed via review again.',
      );
    }

    let canonicalExternalUrl: string | undefined;
    let nextHostname: string | undefined;
    if (dto.externalUrl !== undefined) {
      const parsed = new URL(dto.externalUrl.trim());
      canonicalExternalUrl = parsed.toString();
      nextHostname = parsed.hostname.slice(0, 200);
    }

    const now = new Date();
    const atomicVerificationUpdate: Prisma.DocumentUpdateManyMutationInput = {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.description !== undefined
        ? { description: dto.description?.trim() || null }
        : {}),
      ...(dto.category !== undefined
        ? { category: dto.category?.trim() || null }
        : {}),
      ...(canonicalExternalUrl !== undefined
        ? {
            externalUrl: canonicalExternalUrl,
            originalFileName: nextHostname,
          }
        : {}),
      ...(dto.documentType !== undefined ? { documentType: dto.documentType } : {}),
      ...(dto.verificationStatus !== undefined
        ? {
            verificationStatus: dto.verificationStatus,
            verifiedById:
              dto.verificationStatus === VerificationStatus.VERIFIED ||
              dto.verificationStatus === VerificationStatus.REJECTED
                ? actor.id
                : null,
            verifiedAt:
              dto.verificationStatus === VerificationStatus.VERIFIED ||
              dto.verificationStatus === VerificationStatus.REJECTED
                ? now
                : null,
          }
        : {}),
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      let doc;
      if (dto.verificationStatus !== undefined) {
        const claimed = await tx.document.updateMany({
          where: {
            id: existing.id,
            archivedAt: null,
            verificationStatus: { not: VerificationStatus.VERIFIED },
          },
          data: atomicVerificationUpdate,
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            'This document has already been verified or is no longer active.',
          );
        }
        doc = await tx.document.findUniqueOrThrow({
          where: { id: existing.id },
          include: DOCUMENT_INCLUDE,
        });
      } else {
        const updateData: Prisma.DocumentUpdateInput = {};
        if (dto.title !== undefined) updateData.title = dto.title;
        if (dto.description !== undefined) {
          updateData.description = dto.description?.trim() || null;
        }
        if (dto.category !== undefined) {
          updateData.category = dto.category?.trim() || null;
        }
        if (canonicalExternalUrl !== undefined) {
          updateData.externalUrl = canonicalExternalUrl;
          if (nextHostname) updateData.originalFileName = nextHostname;
        }
        if (dto.documentType !== undefined) updateData.documentType = dto.documentType;
        doc = await tx.document.update({
          where: { id: existing.id },
          data: updateData,
          include: DOCUMENT_INCLUDE,
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          category: 'document',
          actionType:
            dto.verificationStatus !== undefined
              ? 'DOCUMENT_VERIFICATION_UPDATED'
              : 'DOCUMENT_UPDATED',
          actionDescription: `Document "${doc.title}" updated (${doc.verificationStatus}).`,
          entityType: 'Document',
          entityId: doc.id,
        },
      });

      return doc;
    });

    return this.serialize(updated);
  }

  async archive(actor: AuthenticatedUser, documentId: string) {
    const existing = await this.prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
      include: {
        uploadedBy: { select: { id: true, role: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException(`Document "${documentId}" not found.`);
    }

    if (actor.role === UserRole.STUDENT) {
      if (
        !actor.studentProfileId ||
        existing.studentId !== actor.studentProfileId
      ) {
        throw new ForbiddenException(
          'You do not have permission to archive this document.',
        );
      }
      if (
        existing.uploadedById !== actor.id ||
        existing.sourceType === DocumentSourceType.LINK
      ) {
        throw new ForbiddenException(
          'Students cannot delete or archive staff-managed documents or external links.',
        );
      }
      if (existing.verificationStatus === VerificationStatus.VERIFIED) {
        throw new ForbiddenException(
          'Verified documents cannot be archived by students. Please ask your curator.',
        );
      }
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (!existing.studentId) {
        throw new ForbiddenException(
          'Only administrators can archive shared resource documents.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(
        actor,
        existing.studentId,
      );
      const creatorRole = existing.uploadedBy?.role;
      if (
        existing.uploadedById !== actor.id &&
        creatorRole &&
        creatorRole !== UserRole.STUDENT &&
        creatorRole !== actor.role
      ) {
        throw new ForbiddenException(
          `You cannot delete or archive documents or links created by ${creatorRole.toLowerCase()} staff.`,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id: existing.id },
        data: { archivedAt: new Date() },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          category: 'document',
          actionType: 'DOCUMENT_ARCHIVED',
          actionDescription: `Document "${existing.title}" archived.`,
          entityType: 'Document',
          entityId: existing.id,
        },
      });
    });

    return { archived: true, id: existing.id };
  }

  async uploadBinaryDocument(
    actor: AuthenticatedUser,
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    meta: {
      studentId?: string;
      title?: string;
      description?: string;
      category?: string;
      documentType?: DocumentType;
      folder?: 'documents' | 'submissions' | 'requests';
    },
  ) {
    if (!file || !file.buffer || file.size <= 0) {
      throw new BadRequestException('A non-empty file is required.');
    }
    if (meta.folder === 'requests') {
      throw new BadRequestException(
        'Direct file uploads are not supported for student requests. Please share documents using a link.',
      );
    }
    const maxAllowedBytes =
      meta.folder === 'submissions'
        ? MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES
        : MAX_DOCUMENT_SIZE_BYTES;
    if (file.size > maxAllowedBytes) {
      throw new BadRequestException(
        meta.folder === 'submissions'
          ? 'Assignment submission files must not exceed 5 MB.'
          : `File exceeds maximum allowed size (${Math.round(maxAllowedBytes / (1024 * 1024))} MB).`,
      );
    }

    const originalName =
      Buffer.from(file.originalname || 'attachment', 'latin1')
        .toString('utf8')
        .trim() || 'attachment';

    const rawDeclaredMime = (file.mimetype || '').trim().toLowerCase();
    const inferredMime =
      !rawDeclaredMime || rawDeclaredMime === 'application/octet-stream'
        ? MIME_BY_EXTENSION[path.extname(originalName).toLowerCase()] || 'application/octet-stream'
        : rawDeclaredMime;

    const mimeType = this.assertSafeMimeType(inferredMime);
    if (
      (mimeType === 'text/plain' || mimeType === 'text/csv') &&
      file.size > 1024 * 1024
    ) {
      throw new BadRequestException(
        'Text and CSV uploads must not exceed 1 MB.',
      );
    }
    const resolvedStudentId = await this.resolveTargetStudentForUpload(
      actor,
      meta.studentId,
    );

    assertFilenameMatchesMimeType(originalName, mimeType);
    assertBufferMatchesMimeType(file.buffer, mimeType);
    const safeFileName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const folder = meta.folder === 'submissions' ? 'submissions' : 'documents';
    const storageKey = resolvedStudentId
      ? this.storageService.buildPrivateStudentObjectKey(
          resolvedStudentId,
          folder,
          safeFileName,
        )
      : `private/resources/${randomUUID()}-${safeFileName}`;

    const checksumSha256 = createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    let storageProvider = 'local';
    let writtenLocalPath: string | null = null;
    if (this.storageService.isConfigured()) {
      await this.storageService.uploadPrivateObject({
        key: storageKey,
        body: file.buffer,
        contentType: mimeType,
      });
      storageProvider = this.storageService.getProviderName();
    } else {
      // Best-effort local disk cache; PostgreSQL document_binaries is the durable store when S3 is not configured
      try {
        const targetPath = this.resolveLocalFilePath(storageKey);
        await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.promises.writeFile(targetPath, file.buffer);
        writtenLocalPath = targetPath;
      } catch {
        writtenLocalPath = null;
      }
    }

    let created;
    let savedToDbBinary = false;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const doc = await tx.document.create({
          data: {
            studentId: resolvedStudentId,
            uploadedById: actor.id,
            title: (meta.title || originalName).trim().slice(0, 200),
            description: meta.description?.trim() || null,
            category: meta.category?.trim() || null,
            sourceType: DocumentSourceType.FILE,
            documentType: meta.documentType ?? DocumentType.OTHER,
            verificationStatus:
              actor.role === UserRole.ADMIN
                ? VerificationStatus.VERIFIED
                : VerificationStatus.PENDING,
            verifiedById: actor.role === UserRole.ADMIN ? actor.id : null,
            verifiedAt: actor.role === UserRole.ADMIN ? new Date() : null,
            originalFileName: originalName.slice(0, 200),
            mimeType,
            fileSizeBytes: BigInt(file.size),
            storageProvider,
            storageKey,
            checksumSha256,
          },
          include: DOCUMENT_INCLUDE,
        });

        if (storageProvider === 'local' && tx.documentBinary?.upsert) {
          const binaryData = new Uint8Array(file.buffer);
          await tx.documentBinary.upsert({
            where: { documentId: doc.id },
            create: {
              documentId: doc.id,
              data: binaryData,
            },
            update: {
              data: binaryData,
            },
          });
          savedToDbBinary = true;
        }

        if (storageProvider === 'local' && !writtenLocalPath && !savedToDbBinary) {
          throw new ServiceUnavailableException(
            'Unable to persist uploaded file binary to storage.',
          );
        }

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId: resolvedStudentId,
            category: 'document',
            actionType: 'DOCUMENT_UPLOADED',
            actionDescription: `Document "${doc.title}" (${doc.originalFileName}) uploaded (${storageProvider}).`,
            entityType: 'Document',
            entityId: doc.id,
          },
        });

        return doc;
      });
    } catch (err) {
      if (writtenLocalPath) {
        await fs.promises.unlink(writtenLocalPath).catch(() => undefined);
      }
      throw err;
    }

    return this.serialize(created);
  }

  private resolveEffectiveMimeType(doc: {
    mimeType?: string | null;
    originalFileName?: string | null;
  }): string {
    const normalized = (doc.mimeType || '').trim().toLowerCase();
    if (normalized && normalized !== 'application/octet-stream') {
      return normalized;
    }
    const ext = path.extname((doc.originalFileName || '').trim()).toLowerCase();
    return MIME_BY_EXTENSION[ext] || normalized || 'application/octet-stream';
  }

  private resolveEffectiveDisposition(
    requested: DownloadDisposition,
    mimeType: string,
  ): DownloadDisposition {
    if (
      requested === 'inline' &&
      INLINE_PREVIEWABLE_MIME_TYPES.has(mimeType.toLowerCase())
    ) {
      return 'inline';
    }
    return 'attachment';
  }

  async getDownloadStreamOrRedirect(
    actor: AuthenticatedUser,
    documentId: string,
    disposition: DownloadDisposition = 'attachment',
  ): Promise<
    | {
        mode: 'local';
        filePath: string;
        fileName: string;
        mimeType: string;
        disposition: DownloadDisposition;
      }
    | {
        mode: 'buffer';
        buffer: Buffer;
        fileName: string;
        mimeType: string;
        disposition: DownloadDisposition;
      }
    | {
        mode: 'redirect';
        url: string;
        fileName: string;
        mimeType: string;
        disposition: DownloadDisposition;
      }
  > {
    const doc = await this.assertAndLoadReadableDocument(actor, documentId);

    if (
      doc.sourceType === DocumentSourceType.LINK ||
      doc.storageProvider === 'external-link'
    ) {
      throw new BadRequestException(
        'External document links open directly at their HTTPS URL and do not have a binary file download.',
      );
    }

    const effectiveMimeType = this.resolveEffectiveMimeType(doc);
    const effectiveDisposition = this.resolveEffectiveDisposition(
      disposition,
      effectiveMimeType,
    );

    if (doc.storageProvider === 'local') {
      const existingPath = this.resolveExistingLocalFilePath(doc.storageKey);
      if (existingPath) {
        // Best-effort backfill into PostgreSQL document_binaries so existing disk files survive future redeploys
        if (this.prisma.documentBinary?.upsert) {
          fs.promises
            .readFile(existingPath)
            .then((diskBuf) =>
              this.prisma.documentBinary.upsert({
                where: { documentId: doc.id },
                create: { documentId: doc.id, data: new Uint8Array(diskBuf) },
                update: {},
              }),
            )
            .catch(() => undefined);
        }
        return {
          mode: 'local',
          filePath: existingPath,
          fileName: doc.originalFileName,
          mimeType: effectiveMimeType,
          disposition: effectiveDisposition,
        };
      }

      // Fallback to PostgreSQL binary backup if disk storage was cleared or moved
      if (this.prisma.documentBinary?.findUnique) {
        try {
          const binaryRow = await this.prisma.documentBinary.findUnique({
            where: { documentId: doc.id },
          });
          if (binaryRow?.data) {
            const buf = Buffer.from(binaryRow.data);
            // Best-effort re-hydrate local file on disk for faster subsequent downloads
            try {
              const targetPath = this.resolveLocalFilePath(doc.storageKey);
              await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
              await fs.promises.writeFile(targetPath, buf);
            } catch {
              // Non-blocking: stream directly from buffer
            }
            return {
              mode: 'buffer',
              buffer: buf,
              fileName: doc.originalFileName,
              mimeType: effectiveMimeType,
              disposition: effectiveDisposition,
            };
          }
        } catch {
          // Table may not exist yet on an unmigrated DB; continue to next fallback
        }
      }

      // Secondary fallback: if S3/R2 is configured and the object exists there
      if (this.storageService.isConfigured()) {
        const head = await this.storageService
          .headObject(doc.storageKey)
          .catch(() => ({ exists: false }));
        if (head.exists) {
          const presigned = await this.storageService.getPresignedDownloadUrl(
            doc.storageKey,
            undefined,
            doc.originalFileName,
            effectiveDisposition,
            effectiveDisposition === 'inline' ? effectiveMimeType : undefined,
          );
          return {
            mode: 'redirect',
            url: presigned.url,
            fileName: doc.originalFileName,
            mimeType: effectiveMimeType,
            disposition: effectiveDisposition,
          };
        }
      }

      throw new NotFoundException(
        'Stored file binary was not found on disk. Please re-upload this document.',
      );
    }

    if (
      doc.storageProvider === 'metadata-only' ||
      !this.storageService.isConfigured()
    ) {
      throw new ServiceUnavailableException(
        'No binary file is stored for this document record.',
      );
    }

    const presigned = await this.storageService.getPresignedDownloadUrl(
      doc.storageKey,
      undefined,
      doc.originalFileName,
      effectiveDisposition,
      effectiveDisposition === 'inline' ? effectiveMimeType : undefined,
    );
    return {
      mode: 'redirect',
      url: presigned.url,
      fileName: doc.originalFileName,
      mimeType: effectiveMimeType,
      disposition: effectiveDisposition,
    };
  }

  private async assertAndLoadReadableDocument(
    actor: AuthenticatedUser,
    documentId: string,
  ) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
      include: {
        submissionAttachments: {
          select: {
            submission: {
              select: { assignmentId: true },
            },
          },
        },
        resources: {
          where: {
            archivedAt: null,
            visibility: ResourceVisibility.PUBLISHED,
          },
          select: {
            id: true,
            audienceType: true,
            targetGroupId: true,
            targetStudentId: true,
          },
        },
      },
    });

    if (!doc) {
      throw new NotFoundException(`Document "${documentId}" not found.`);
    }

    if (doc.studentId) {
      await this.ownershipService.assertCanReadStudent(actor, doc.studentId);
      // If this document is an assignment submission attachment, enforce assignment-level isolation
      // so a Curator cannot download attachments submitted exclusively to a Mentor's assignment (and vice versa).
      const linkedAssignmentIds = Array.from(
        new Set(
          (doc.submissionAttachments ?? [])
            .map((a) => a.submission?.assignmentId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      if (
        linkedAssignmentIds.length > 0 &&
        (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) &&
        typeof this.ownershipService.assertCanAccessAssignment === 'function'
      ) {
        let canAccessAnyLinkedAssignment = false;
        for (const linkedId of linkedAssignmentIds) {
          try {
            await this.ownershipService.assertCanAccessAssignment(
              actor,
              linkedId,
              false,
            );
            canAccessAnyLinkedAssignment = true;
            break;
          } catch {
            // Try remaining linked assignments if shared across multiple
          }
        }
        if (!canAccessAnyLinkedAssignment) {
          throw new ForbiddenException(
            'You do not have permission to download attachments for this assignment.',
          );
        }
      }
    } else if (actor.role !== UserRole.ADMIN) {
      let hasResourceAccess = false;
      if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
        if (doc.uploadedById === actor.id) {
          hasResourceAccess = true;
        } else if (doc.resources.length > 0) {
          const assignedIds = await this.ownershipService.getAccessibleStudentIds(
            actor,
            false,
          );
          const groupMemberships =
            assignedIds.length > 0
              ? await this.prisma.studentGroupMembership.findMany({
                  where: { studentId: { in: assignedIds }, leftAt: null },
                  select: { groupId: true },
                  distinct: ['groupId'],
                })
              : [];
          const curatorGroupIds = new Set(groupMemberships.map((m) => m.groupId));
          hasResourceAccess = doc.resources.some(
            (res) =>
              res.audienceType === 'ALL_STUDENTS' ||
              (res.audienceType === 'GROUP' &&
                Boolean(res.targetGroupId) &&
                curatorGroupIds.has(res.targetGroupId!)) ||
              (res.audienceType === 'INDIVIDUAL_STUDENT' &&
                Boolean(res.targetStudentId) &&
                assignedIds.includes(res.targetStudentId!)),
          );
        }
      } else if (
        actor.role === UserRole.STUDENT &&
        actor.studentProfileId &&
        doc.resources.length > 0
      ) {
        const memberships = await this.prisma.studentGroupMembership.findMany({
          where: { studentId: actor.studentProfileId, leftAt: null },
          select: { groupId: true },
        });
        const groupIds = new Set(memberships.map((m) => m.groupId));
        hasResourceAccess = doc.resources.some(
          (res) =>
            res.audienceType === 'ALL_STUDENTS' ||
            (res.audienceType === 'GROUP' &&
              Boolean(res.targetGroupId) &&
              groupIds.has(res.targetGroupId!)) ||
            (res.audienceType === 'INDIVIDUAL_STUDENT' &&
              res.targetStudentId === actor.studentProfileId),
        );
      }

      if (!hasResourceAccess) {
        throw new ForbiddenException(
          'You do not have permission to download this document.',
        );
      }
    }

    return doc;
  }

  /**
   * Generates a short-lived private S3 presigned download URL strictly after
   * server-side document ownership verification. Files are never public.
   */
  async getPrivateDownloadUrl(
    actor: AuthenticatedUser,
    documentId: string,
    disposition: DownloadDisposition = 'attachment',
  ) {
    const doc = await this.assertAndLoadReadableDocument(actor, documentId);

    if (
      doc.sourceType === DocumentSourceType.LINK ||
      doc.storageProvider === 'external-link'
    ) {
      throw new BadRequestException(
        'External document links open directly at their HTTPS URL and do not have a binary file download.',
      );
    }

    const effectiveMimeType = this.resolveEffectiveMimeType(doc);
    const effectiveDisposition = this.resolveEffectiveDisposition(
      disposition,
      effectiveMimeType,
    );

    if (doc.storageProvider === 'local') {
      const existingPath = this.resolveExistingLocalFilePath(doc.storageKey);
      let hasDbBinary = false;
      if (!existingPath && this.prisma.documentBinary?.findUnique) {
        try {
          const row = await this.prisma.documentBinary.findUnique({
            where: { documentId: doc.id },
            select: { documentId: true },
          });
          hasDbBinary = Boolean(row);
        } catch {
          hasDbBinary = false;
        }
      }
      if (!existingPath && !hasDbBinary) {
        throw new NotFoundException(
          'Stored file binary was not found on disk. Please re-upload this document.',
        );
      }
      return {
        documentId: doc.id,
        fileName: doc.originalFileName,
        mimeType: effectiveMimeType,
        url:
          effectiveDisposition === 'inline'
            ? `/api/v1/documents/${doc.id}/download?disposition=inline`
            : `/api/v1/documents/${doc.id}/download`,
        provider: 'local',
        disposition: effectiveDisposition,
      };
    }

    if (
      doc.storageProvider === 'metadata-only' ||
      !this.storageService.isConfigured()
    ) {
      throw new ServiceUnavailableException(
        'Binary file storage (S3/R2) is not configured for this document. Only document metadata is currently stored.',
      );
    }

    const presigned = await this.storageService.getPresignedDownloadUrl(
      doc.storageKey,
      undefined,
      doc.originalFileName,
      effectiveDisposition,
      effectiveDisposition === 'inline' ? effectiveMimeType : undefined,
    );

    return {
      documentId: doc.id,
      fileName: doc.originalFileName,
      mimeType: effectiveMimeType,
      disposition: effectiveDisposition,
      ...presigned,
    };
  }

  async replaceBinaryFile(
    actor: AuthenticatedUser,
    documentId: string,
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ) {
    if (!file || !file.buffer || file.size <= 0) {
      throw new BadRequestException('A non-empty file is required.');
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024))} MB).`,
      );
    }

    const existing = await this.prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
      include: {
        uploadedBy: { select: { id: true, role: true } },
        submissionAttachments: { select: { id: true }, take: 1 },
      },
    });
    if (!existing) {
      throw new NotFoundException(`Document "${documentId}" not found.`);
    }
    if (
      existing.sourceType === DocumentSourceType.LINK ||
      existing.storageProvider === 'external-link'
    ) {
      throw new BadRequestException(
        'Cannot upload a binary file to an external link document.',
      );
    }

    const isSubmissionDocument =
      existing.storageKey.includes('/submissions/') ||
      (existing.submissionAttachments?.length ?? 0) > 0;
    if (
      isSubmissionDocument &&
      file.size > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES
    ) {
      throw new BadRequestException(
        'Assignment submission files must not exceed 5 MB.',
      );
    }

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId || existing.studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'You do not have permission to replace this document file.',
        );
      }
      if (existing.uploadedById !== actor.id) {
        throw new ForbiddenException(
          'Students can only replace files they uploaded themselves.',
        );
      }
      if (existing.verificationStatus === VerificationStatus.VERIFIED) {
        throw new ForbiddenException(
          'Verified documents cannot be modified by students.',
        );
      }
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (!existing.studentId) {
        throw new ForbiddenException(
          'Only administrators can replace shared resource files.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(actor, existing.studentId);
      const creatorRole = existing.uploadedBy?.role;
      if (
        existing.uploadedById !== actor.id &&
        creatorRole &&
        creatorRole !== UserRole.STUDENT &&
        creatorRole !== actor.role
      ) {
        throw new ForbiddenException(
          `You cannot replace files created by ${creatorRole.toLowerCase()} staff.`,
        );
      }
    }

    const originalName =
      Buffer.from(file.originalname || 'attachment', 'latin1')
        .toString('utf8')
        .trim() || 'attachment';
    const rawDeclaredMime = (file.mimetype || '').trim().toLowerCase();
    const inferredMime =
      !rawDeclaredMime || rawDeclaredMime === 'application/octet-stream'
        ? MIME_BY_EXTENSION[path.extname(originalName).toLowerCase()] ||
          'application/octet-stream'
        : rawDeclaredMime;
    const mimeType = this.assertSafeMimeType(inferredMime);
    if (
      (mimeType === 'text/plain' || mimeType === 'text/csv') &&
      file.size > 1024 * 1024
    ) {
      throw new BadRequestException(
        'Text and CSV uploads must not exceed 1 MB.',
      );
    }
    assertFilenameMatchesMimeType(originalName, mimeType);
    assertBufferMatchesMimeType(file.buffer, mimeType);

    const safeFileName = originalName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const storageKey = existing.studentId
      ? this.storageService.buildPrivateStudentObjectKey(
          existing.studentId,
          'documents',
          safeFileName,
        )
      : `private/resources/${randomUUID()}-${safeFileName}`;
    const checksumSha256 = createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    let storageProvider = 'local';
    if (this.storageService.isConfigured()) {
      await this.storageService.uploadPrivateObject({
        key: storageKey,
        body: file.buffer,
        contentType: mimeType,
      });
      storageProvider = this.storageService.getProviderName();
    } else {
      try {
        const targetPath = this.resolveLocalFilePath(storageKey);
        await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.promises.writeFile(targetPath, file.buffer);
      } catch {
        // Non-blocking: PostgreSQL document_binaries persists the file
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const resetVerification =
        actor.role === UserRole.STUDENT &&
        existing.verificationStatus !== VerificationStatus.PENDING;

      const doc = await tx.document.update({
        where: { id: existing.id },
        data: {
          originalFileName: originalName.slice(0, 200),
          mimeType,
          fileSizeBytes: BigInt(file.size),
          storageProvider,
          storageKey,
          checksumSha256,
          ...(resetVerification
            ? {
                verificationStatus: VerificationStatus.PENDING,
                verifiedById: null,
                verifiedAt: null,
              }
            : {}),
        },
        include: DOCUMENT_INCLUDE,
      });

      if (storageProvider === 'local' && tx.documentBinary?.upsert) {
        const binaryData = new Uint8Array(file.buffer);
        await tx.documentBinary.upsert({
          where: { documentId: doc.id },
          create: { documentId: doc.id, data: binaryData },
          update: { data: binaryData },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          category: 'document',
          actionType: 'DOCUMENT_FILE_REPLACED',
          actionDescription: `Document "${doc.title}" file re-uploaded (${doc.originalFileName}).`,
          entityType: 'Document',
          entityId: doc.id,
        },
      });

      return doc;
    });

    return this.serialize(updated);
  }
}
