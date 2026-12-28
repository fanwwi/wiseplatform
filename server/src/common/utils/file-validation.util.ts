import { BadRequestException } from '@nestjs/common';
import * as path from 'path';

export const ALLOWED_EXTENSIONS_BY_MIME: Record<string, readonly string[]> = {
  'application/pdf': ['.pdf'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-powerpoint': ['.ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'text/plain': ['.txt', '.md', '.log'],
  'text/csv': ['.csv'],
  'application/zip': ['.zip'],
};

/**
 * Strict allowlist of MIME types safe to serve with `Content-Disposition: inline`
 * for in-browser new-tab viewing. Active/scriptable formats (HTML, SVG, JS) are
 * never permitted here or at upload time.
 */
export const INLINE_PREVIEWABLE_MIME_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
]);

export const MIME_BY_EXTENSION: Record<string, string> = Object.entries(
  ALLOWED_EXTENSIONS_BY_MIME,
).reduce<Record<string, string>>((acc, [mime, exts]) => {
  for (const ext of exts) {
    acc[ext] = mime;
  }
  return acc;
}, {});

const OOXML_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
]);

const OLE2_MIMES = new Set([
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
]);

function startsWithBytes(buffer: Buffer, signature: number[]): boolean {
  if (buffer.length < signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (buffer[i] !== signature[i]) return false;
  }
  return true;
}

export function assertFilenameMatchesMimeType(
  fileName: string,
  normalizedMime: string,
): void {
  const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[normalizedMime];
  if (!allowedExts) {
    throw new BadRequestException(`Unsupported MIME type "${normalizedMime}".`);
  }

  const ext = path.extname((fileName || '').trim()).toLowerCase();
  if (!ext || !allowedExts.includes(ext)) {
    throw new BadRequestException(
      `File extension "${ext || 'none'}" does not match declared MIME type "${normalizedMime}". Allowed extensions: ${allowedExts.join(', ')}.`,
    );
  }
}

const POLYGLOT_HTML_SCRIPT_REGEX =
  /<\s*(?:script|iframe|svg|object|embed|html|!doctype\s+html)\b|<\?php\b/i;

const PDF_ACTIVE_CONTENT_REGEX =
  /\/(?:JavaScript|JS|Launch|RichMedia)\b/i;

function assertNoEmbeddedPolyglotPayload(
  buffer: Buffer,
  label: string,
): void {
  // Scan ASCII/latin1 representation for disguised HTML/SVG/PHP polyglot payloads
  // embedded inside image comments, EXIF chunks, or trailing bytes.
  const latin1 = buffer.toString('latin1');
  if (POLYGLOT_HTML_SCRIPT_REGEX.test(latin1)) {
    throw new BadRequestException(
      `Disguised active script or HTML content is not permitted in ${label} uploads.`,
    );
  }
}

export function assertBufferMatchesMimeType(
  buffer: Buffer,
  normalizedMime: string,
): void {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestException('File payload cannot be empty.');
  }

  if (normalizedMime === 'application/pdf') {
    // %PDF-
    if (!startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      throw new BadRequestException(
        'Uploaded file content does not match a valid PDF signature.',
      );
    }
    const pdfLatin1 = buffer.toString('latin1');
    if (PDF_ACTIVE_CONTENT_REGEX.test(pdfLatin1)) {
      throw new BadRequestException(
        'PDF documents containing embedded JavaScript or active launch actions are not permitted.',
      );
    }
    return;
  }

  if (normalizedMime === 'image/png') {
    if (
      !startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ) {
      throw new BadRequestException(
        'Uploaded file content does not match a valid PNG image signature.',
      );
    }
    assertNoEmbeddedPolyglotPayload(buffer, 'PNG image');
    return;
  }

  if (normalizedMime === 'image/jpeg') {
    if (!startsWithBytes(buffer, [0xff, 0xd8, 0xff])) {
      throw new BadRequestException(
        'Uploaded file content does not match a valid JPEG image signature.',
      );
    }
    assertNoEmbeddedPolyglotPayload(buffer, 'JPEG image');
    return;
  }

  if (normalizedMime === 'image/webp') {
    const isRiff = startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46]);
    const isWebp =
      buffer.length >= 12 &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP';
    if (!isRiff || !isWebp) {
      throw new BadRequestException(
        'Uploaded file content does not match a valid WEBP image signature.',
      );
    }
    assertNoEmbeddedPolyglotPayload(buffer, 'WEBP image');
    return;
  }

  if (OOXML_MIMES.has(normalizedMime)) {
    // ZIP / OOXML local file header PK\x03\x04 or empty archive PK\x05\x06
    const isZip =
      startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
      startsWithBytes(buffer, [0x50, 0x4b, 0x05, 0x06]);
    if (!isZip) {
      throw new BadRequestException(
        `Uploaded file content does not match an authentic ${normalizedMime} archive signature.`,
      );
    }
    return;
  }

  if (OLE2_MIMES.has(normalizedMime)) {
    // Legacy Office compound document header D0 CF 11 E0 A1 B1 1A E1
    if (
      !startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    ) {
      throw new BadRequestException(
        `Uploaded file content does not match a valid Office document signature (${normalizedMime}).`,
      );
    }
    return;
  }

  if (normalizedMime === 'text/plain' || normalizedMime === 'text/csv') {
    // Reject binary null bytes and disguised active HTML/SVG payloads across the entire text buffer
    if (buffer.includes(0x00)) {
      throw new BadRequestException(
        'Binary content is not permitted for text/csv uploads.',
      );
    }
    const content = buffer.toString('utf8').toLowerCase();
    if (/<\s*(script|html|iframe|svg|object|embed)\b/.test(content)) {
      throw new BadRequestException(
        'HTML or active script payloads are not permitted in document uploads.',
      );
    }
    return;
  }

  throw new BadRequestException(`Unsupported MIME type "${normalizedMime}".`);
}

export function sanitizeContentDispositionFilename(fileName: string): string {
  return (fileName || 'document')
    .replace(/[\r\n"\\/]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .slice(0, 120);
}
