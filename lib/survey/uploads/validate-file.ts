import path from "node:path";
import {
  UPLOAD_ALLOWED_EXTENSIONS,
  UPLOAD_ALLOWED_MIME_TYPES,
  UPLOAD_MAX_BYTES,
  type UploadAllowedMime,
} from "./constants";

export type FileValidationResult =
  | {
      ok: true;
      mimeType: UploadAllowedMime;
      extension: (typeof UPLOAD_ALLOWED_EXTENSIONS)[number];
      safeOriginalName: string;
    }
  | { ok: false; message: string };

function sniffMime(buffer: Buffer): UploadAllowedMime | null {
  if (buffer.length >= 4) {
    // %PDF
    if (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    ) {
      return "application/pdf";
    }
    // PNG
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return "image/png";
    }
    // JPEG
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return "image/jpeg";
    }
    // GIF87a / GIF89a
    if (
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38 &&
      (buffer[4] === 0x37 || buffer[4] === 0x39) &&
      buffer[5] === 0x61
    ) {
      return "image/gif";
    }
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function extensionForMime(
  mime: UploadAllowedMime,
  requestedExt: string,
): (typeof UPLOAD_ALLOWED_EXTENSIONS)[number] {
  if (mime === "application/pdf") return ".pdf";
  if (mime === "image/png") return ".png";
  if (mime === "image/gif") return ".gif";
  if (mime === "image/webp") return ".webp";
  if (requestedExt === ".jpeg") return ".jpeg";
  return ".jpg";
}

function sanitizeOriginalName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ()[\]]+/g, "_").trim();
  return base.slice(0, 180) || "upload";
}

export function validateUploadBuffer(input: {
  buffer: Buffer;
  originalName: string;
  declaredMime?: string;
  maxBytes?: number;
  /** When true, reject PDFs (used for branding logos). */
  imagesOnly?: boolean;
}): FileValidationResult {
  const maxBytes = input.maxBytes ?? UPLOAD_MAX_BYTES;
  if (input.buffer.length === 0) {
    return { ok: false, message: "Empty file uploads are not allowed." };
  }
  if (input.buffer.length > maxBytes) {
    return {
      ok: false,
      message: `File is too large. Maximum size is ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  const sniffed = sniffMime(input.buffer);
  if (!sniffed) {
    return {
      ok: false,
      message: input.imagesOnly
        ? "Only PNG, JPEG, GIF, or WebP images are allowed."
        : "Only PNG, JPEG, GIF, WebP, or PDF files are allowed.",
    };
  }
  if (input.imagesOnly && sniffed === "application/pdf") {
    return {
      ok: false,
      message: "Only PNG, JPEG, GIF, or WebP images are allowed for logos.",
    };
  }

  if (
    input.declaredMime &&
    input.declaredMime !== "application/octet-stream" &&
    !(UPLOAD_ALLOWED_MIME_TYPES as readonly string[]).includes(input.declaredMime)
  ) {
    return {
      ok: false,
      message: "That file type is not allowed.",
    };
  }

  // Declared MIME must not contradict sniffed type (when provided and known).
  if (
    input.declaredMime &&
    (UPLOAD_ALLOWED_MIME_TYPES as readonly string[]).includes(input.declaredMime) &&
    input.declaredMime !== sniffed
  ) {
    // jpeg aliasing: image/jpg is uncommon; treat mismatch as reject
    return {
      ok: false,
      message: "File content does not match the declared type.",
    };
  }

  const original = sanitizeOriginalName(input.originalName);
  const requestedExt = path.extname(original).toLowerCase();
  if (
    requestedExt &&
    !(UPLOAD_ALLOWED_EXTENSIONS as readonly string[]).includes(requestedExt)
  ) {
    return {
      ok: false,
      message: "File extension is not allowed. Use PNG, JPEG, GIF, WebP, or PDF.",
    };
  }

  const extension = extensionForMime(sniffed, requestedExt);
  // If an extension was provided, it must match the sniffed family.
  if (requestedExt) {
    const okExt =
      (sniffed === "image/jpeg" && (requestedExt === ".jpg" || requestedExt === ".jpeg")) ||
      (sniffed === "image/png" && requestedExt === ".png") ||
      (sniffed === "image/gif" && requestedExt === ".gif") ||
      (sniffed === "image/webp" && requestedExt === ".webp") ||
      (sniffed === "application/pdf" && requestedExt === ".pdf");
    if (!okExt) {
      return {
        ok: false,
        message: "File extension does not match the file contents.",
      };
    }
  }

  return {
    ok: true,
    mimeType: sniffed,
    extension,
    safeOriginalName: original.endsWith(extension)
      ? original
      : `${original.replace(/\.[^.]+$/, "") || "upload"}${extension}`,
  };
}
