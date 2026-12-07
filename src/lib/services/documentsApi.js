import { API_BASE_URL, apiClient } from "../apiClient.js";
import { mapDocument, normalizePaginatedResponse } from "../apiMappers.js";

function cleanPayload(obj) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined && value !== "") {
      cleaned[key] = value;
    }
  }
  return cleaned;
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

  async uploadFile({ file, studentId, title, documentType = "OTHER", folder = "documents" }) {
    const formData = new FormData();
    formData.append("file", file);
    if (studentId) formData.append("studentId", studentId);
    if (title) formData.append("title", title);
    if (documentType) formData.append("documentType", documentType);
    if (folder) formData.append("folder", folder);

    const response = await fetch(`${API_BASE_URL}/documents/upload`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    if (!response.ok) {
      let msg = `Upload failed (${response.status})`;
      try {
        const err = await response.json();
        if (err?.message) {
          msg = Array.isArray(err.message) ? err.message.join(". ") : String(err.message);
        }
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const raw = await response.json();
    return mapDocument(raw);
  },

  getDirectDownloadUrl(documentId) {
    return `${API_BASE_URL}/documents/${documentId}/download`;
  },

  async presignUpload(payload) {
    return apiClient.post(
      "/documents/presign-upload",
      cleanPayload({
        studentId: payload.studentId || undefined,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        fileSizeBytes: Number(payload.fileSizeBytes || 0),
        folder: payload.folder || "documents",
      }),
    );
  },

  async create(payload) {
    const body = cleanPayload({
      studentId: payload.studentId || undefined,
      title: payload.title?.trim(),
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
    const body = cleanPayload({
      title: payload.title?.trim(),
      documentType: payload.documentType || undefined,
      verificationStatus: payload.verificationStatus || undefined,
    });
    const raw = await apiClient.patch(`/documents/${documentId}`, body);
    return mapDocument(raw);
  },

  async archive(documentId) {
    return apiClient.delete(`/documents/${documentId}`);
  },

  async getDownloadUrl(documentId) {
    return apiClient.get(`/documents/${documentId}/download-url`);
  },
};
