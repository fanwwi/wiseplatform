import { API_BASE_URL, apiClient } from "../apiClient.js";
import { cleanPayload } from "../payloadUtils.js";
import { mapDocument, normalizePaginatedResponse } from "../apiMappers.js";

export const MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_SUBMISSION_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "txt",
  "rtf",
  "png",
  "jpg",
  "jpeg",
  "webp",
];

export const PREVIEWABLE_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
]);

export const PREVIEWABLE_DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "txt",
  "md",
  "log",
  "csv",
]);

const PREVIEW_MIME_BY_EXTENSION = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  log: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

export function resolvePreviewMimeType(doc, ...candidateMimes) {
  for (const raw of [...candidateMimes, doc?.mimeType]) {
    const base = String(raw || "").split(";")[0].trim().toLowerCase();
    if (base && PREVIEWABLE_DOCUMENT_MIME_TYPES.has(base)) {
      if (base === "text/plain" || base === "text/csv") {
        return `${base}; charset=utf-8`;
      }
      return base;
    }
  }
  const name = String(doc?.originalFileName || "").trim().toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop() : "";
  if (ext && PREVIEW_MIME_BY_EXTENSION[ext]) {
    return PREVIEW_MIME_BY_EXTENSION[ext];
  }
  return "application/pdf";
}

export function isDocumentPreviewable(doc) {
  if (!doc || doc.isExternalLink || !doc.hasBinaryObject) return false;
  const mime = String(doc.mimeType || "").trim().toLowerCase();
  if (mime && mime !== "application/octet-stream") {
    return PREVIEWABLE_DOCUMENT_MIME_TYPES.has(mime);
  }
  const name = String(doc.originalFileName || "").trim().toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop() : "";
  return Boolean(ext && PREVIEWABLE_DOCUMENT_EXTENSIONS.has(ext));
}

export function validateAssignmentSubmissionFile(file) {
  if (!file) return { valid: false, code: "NO_FILE" };
  if (file.size > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES) {
    return { valid: false, code: "FILE_TOO_LARGE", maxBytes: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES };
  }
  const name = String(file.name || "").toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop() : "";
  if (!ext || !ALLOWED_SUBMISSION_EXTENSIONS.includes(ext)) {
    return { valid: false, code: "UNSUPPORTED_TYPE", ext };
  }
  return { valid: true };
}

export const documentsApi = {
  async getStorageStatus(options = {}) {
    return apiClient.get("/documents/storage-status", options);
  },

  async list(params = {}, options = {}) {
    const response = await apiClient.get("/documents", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        search: params.search?.trim() || undefined,
        studentId: params.studentId || undefined,
        documentType: params.documentType || undefined,
        sourceType: params.sourceType || undefined,
        verificationStatus: params.verificationStatus || undefined,
        includeArchived: params.includeArchived ? true : undefined,
      },
    });
    const normalized = normalizePaginatedResponse(
      {
        data: response?.data || response?.items || [],
        meta: response?.meta || {},
      },
      mapDocument,
    );
    return {
      ...normalized,
      storage: response?.storage || null,
    };
  },

  async listByStudent(studentId, options = {}) {
    const list = await apiClient.get(`/documents/students/${studentId}`, options);
    return Array.isArray(list) ? list.map(mapDocument).filter(Boolean) : [];
  },

  async uploadFile({
    file,
    studentId,
    title,
    description,
    category,
    documentType = "OTHER",
    folder = "documents",
  }) {
    if (folder === "submissions" && file) {
      const check = validateAssignmentSubmissionFile(file);
      if (!check.valid) {
        const msg =
          check.code === "FILE_TOO_LARGE"
            ? "File exceeds the 5 MB upload limit for assignment submissions."
            : "Unsupported file type. Allowed: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.";
        const err = new Error(msg);
        err.code = check.code;
        throw err;
      }
    }
    const formData = new FormData();
    formData.append("file", file);
    if (studentId) formData.append("studentId", studentId);
    if (title) formData.append("title", title);
    if (description) formData.append("description", description);
    if (category) formData.append("category", category);
    if (documentType) formData.append("documentType", documentType);
    if (folder) formData.append("folder", folder);

    // Route through apiClient so expired tokens automatically trigger single-flight 401 refresh
    const raw = await apiClient.post("/documents/upload", formData);
    return mapDocument(raw);
  },

  async createLink(payload) {
    const body = cleanPayload({
      studentId: payload.studentId,
      title: payload.title?.trim(),
      externalUrl: payload.externalUrl?.trim(),
      description: payload.description?.trim() || undefined,
      category: payload.category?.trim() || undefined,
      documentType: payload.documentType || "OTHER",
    });
    const raw = await apiClient.post("/documents/links", body);
    return mapDocument(raw);
  },

  getDirectDownloadUrl(documentId) {
    return `${API_BASE_URL}/documents/${documentId}/download`;
  },

  getDirectViewUrl(documentId) {
    return `${API_BASE_URL}/documents/${documentId}/download?disposition=inline`;
  },

  async presignUpload(payload) {
    const folder = payload.folder || "documents";
    if (
      folder === "submissions" &&
      Number(payload.fileSizeBytes || 0) > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES
    ) {
      throw new Error("File exceeds the 5 MB upload limit for assignment submissions.");
    }
    return apiClient.post(
      "/documents/presign-upload",
      cleanPayload({
        studentId: payload.studentId || undefined,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        fileSizeBytes: Number(payload.fileSizeBytes || 0),
        folder,
      }),
    );
  },

  async create(payload) {
    const body = cleanPayload({
      studentId: payload.studentId || undefined,
      title: payload.title?.trim(),
      description: payload.description?.trim() || undefined,
      category: payload.category?.trim() || undefined,
      documentType: payload.documentType || "OTHER",
      originalFileName: payload.originalFileName?.trim(),
      mimeType: payload.mimeType?.trim() || "application/pdf",
      fileSizeBytes: Math.max(1, Number(payload.fileSizeBytes || 1)),
      storageKey: payload.storageKey || undefined,
      checksumSha256: payload.checksumSha256 || undefined,
    });
    const raw = await apiClient.post("/documents", body);
    return mapDocument(raw);
  },

  async update(documentId, payload) {
    const body = {};
    if (payload.title !== undefined) body.title = payload.title?.trim();
    if (payload.description !== undefined) body.description = payload.description;
    if (payload.category !== undefined) body.category = payload.category;
    if (payload.externalUrl !== undefined) body.externalUrl = payload.externalUrl?.trim();
    if (payload.documentType !== undefined) body.documentType = payload.documentType;
    if (payload.verificationStatus !== undefined) {
      body.verificationStatus = payload.verificationStatus;
    }
    const raw = await apiClient.patch(`/documents/${documentId}`, body);
    return mapDocument(raw);
  },

  async archive(documentId) {
    return apiClient.delete(`/documents/${documentId}`);
  },

  async replaceFile(documentId, file) {
    const formData = new FormData();
    formData.append("file", file);
    const raw = await apiClient.post(`/documents/${documentId}/replace-file`, formData);
    return mapDocument(raw);
  },

  async getDownloadUrl(documentId, options = {}) {
    return apiClient.get(`/documents/${documentId}/download-url`, {
      query: options.disposition ? { disposition: options.disposition } : undefined,
    });
  },

  async getViewUrl(documentId) {
    return apiClient.get(`/documents/${documentId}/download-url`, {
      query: { disposition: "inline" },
    });
  },
};
