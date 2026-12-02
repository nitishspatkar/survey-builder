export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const UPLOAD_MAX_FILES_PER_QUESTION = 3;

export const UPLOAD_ALLOWED_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".pdf",
] as const;

export const UPLOAD_ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
] as const;

export type UploadAllowedMime = (typeof UPLOAD_ALLOWED_MIME_TYPES)[number];

export type UploadedFileRef = {
  fileId: string;
  originalName: string;
  mimeType: UploadAllowedMime;
  sizeBytes: number;
};

/** Answer payload for file_upload questions (not a bare array, to keep AnswerValue unions clean). */
export type FileUploadAnswer = {
  files: UploadedFileRef[];
};

export type StoredUploadMeta = UploadedFileRef & {
  surveyId: string;
  storedName: string;
  createdAt: string;
  preview: boolean;
};

export function isUploadedFileRef(value: unknown): value is UploadedFileRef {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<UploadedFileRef>;
  return (
    typeof candidate.fileId === "string" &&
    candidate.fileId.length > 0 &&
    typeof candidate.originalName === "string" &&
    typeof candidate.mimeType === "string" &&
    typeof candidate.sizeBytes === "number" &&
    Number.isFinite(candidate.sizeBytes)
  );
}

export function isUploadedFileRefList(value: unknown): value is UploadedFileRef[] {
  return Array.isArray(value) && value.every(isUploadedFileRef);
}

export function isFileUploadAnswer(value: unknown): value is FileUploadAnswer {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    isUploadedFileRefList((value as FileUploadAnswer).files)
  );
}
