import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  documentsApi,
  isDocumentPreviewable,
  resolvePreviewMimeType,
} from "../services/documentsApi.js";
import { toSafeDownloadUrl } from "../urlSafety.js";

const repoRoot = path.resolve(process.cwd());

test("isDocumentPreviewable identifies browser-renderable document files safely", () => {
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: true,
      mimeType: "application/pdf",
      originalFileName: "transcript.pdf",
    }),
    true,
  );
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: true,
      mimeType: "image/png",
      originalFileName: "ielts.png",
    }),
    true,
  );
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: true,
      mimeType: "application/octet-stream",
      originalFileName: "scan.jpg",
    }),
    true,
  );
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: true,
      mimeType: "text/plain",
      originalFileName: "notes.txt",
    }),
    true,
  );

  // Non-previewable or non-binary documents must not advertise inline preview
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: true,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      originalFileName: "essay.docx",
    }),
    false,
  );
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: true,
      mimeType: "application/zip",
      originalFileName: "archive.zip",
    }),
    false,
  );
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: true,
      hasBinaryObject: false,
      mimeType: "application/pdf",
      originalFileName: "link.pdf",
    }),
    false,
  );
  assert.equal(
    isDocumentPreviewable({
      isExternalLink: false,
      hasBinaryObject: false,
      mimeType: "application/pdf",
      originalFileName: "missing.pdf",
    }),
    false,
  );
});

test("documentsApi.getDirectViewUrl builds a safe inline preview URL", () => {
  const docId = "70000000-0000-4000-8000-000000000011";
  const viewUrl = documentsApi.getDirectViewUrl(docId);
  assert.match(viewUrl, new RegExp(`/documents/${docId}/download\\?disposition=inline$`));
  assert.equal(toSafeDownloadUrl(viewUrl), viewUrl);
});

test("resolvePreviewMimeType guarantees exact inline MIME type for PDFs, images, and text", () => {
  assert.equal(
    resolvePreviewMimeType(
      { originalFileName: "transcript.pdf", mimeType: "application/octet-stream" },
      "application/octet-stream",
      "application/octet-stream",
    ),
    "application/pdf",
  );
  assert.equal(
    resolvePreviewMimeType(
      { originalFileName: "scan.png", mimeType: "image/png" },
      "image/png",
    ),
    "image/png",
  );
  assert.equal(
    resolvePreviewMimeType(
      { originalFileName: "notes.txt", mimeType: "text/plain" },
      "text/plain",
    ),
    "text/plain; charset=utf-8",
  );
});

test("StudentDocumentsPanel renders View / Посмотреть button next to Download / Скачать and uses typed Blob inline preview", () => {
  const panelSource = fs.readFileSync(
    path.join(repoRoot, "src/components/documents/StudentDocumentsPanel.jsx"),
    "utf8",
  );
  assert.match(panelSource, /isDocumentPreviewable\(doc\)/);
  assert.match(panelSource, /tr\("View", "Посмотреть"\)/);
  assert.match(panelSource, /tr\("Open in new tab", "Открыть в новой вкладке"\)/);
  assert.match(panelSource, /documentsApi\.getViewUrl\(doc\.id\)/);
  assert.match(panelSource, /documentsApi\.getDirectViewUrl\(doc\.id\)/);
  assert.match(panelSource, /resolvePreviewMimeType\(/);
  assert.match(panelSource, /new Blob\(\[buffer\], \{ type: resolvedMime \}\)/);
});
