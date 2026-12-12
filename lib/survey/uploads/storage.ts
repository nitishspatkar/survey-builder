import { randomUUID } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import {
  type StoredUploadMeta,
  type UploadedFileRef,
} from "./constants";
import { validateUploadBuffer } from "./validate-file";

const FILE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function uploadsRoot(): string {
  return path.join(process.cwd(), "data", "uploads");
}

function surveyDir(surveyId: string): string {
  const safeSurveyId = surveyId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return path.join(uploadsRoot(), safeSurveyId);
}

function metaPath(surveyId: string, fileId: string): string {
  return path.join(surveyDir(surveyId), `${fileId}.json`);
}

function assertSafeFileId(fileId: string): void {
  if (!FILE_ID_RE.test(fileId)) {
    throw new Error("Invalid file id.");
  }
}

export function storeSurveyUpload(input: {
  surveyId: string;
  buffer: Buffer;
  originalName: string;
  declaredMime?: string;
  preview?: boolean;
  imagesOnly?: boolean;
  maxBytes?: number;
}): UploadedFileRef {
  const validation = validateUploadBuffer({
    buffer: input.buffer,
    originalName: input.originalName,
    declaredMime: input.declaredMime,
    imagesOnly: input.imagesOnly,
    maxBytes: input.maxBytes,
  });
  if (!validation.ok) {
    throw new Error(validation.message);
  }

  const fileId = randomUUID();
  const dir = surveyDir(input.surveyId);
  mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });

  const storedName = `${fileId}${validation.extension}`;
  const binaryPath = path.join(dir, storedName);
  const tempPath = `${binaryPath}.${process.pid}.tmp`;

  writeFileSync(/*turbopackIgnore: true*/ tempPath, input.buffer);
  renameSync(/*turbopackIgnore: true*/ tempPath, binaryPath);

  const meta: StoredUploadMeta = {
    fileId,
    originalName: validation.safeOriginalName,
    mimeType: validation.mimeType,
    sizeBytes: input.buffer.length,
    surveyId: input.surveyId,
    storedName,
    createdAt: new Date().toISOString(),
    preview: Boolean(input.preview),
  };
  writeFileSync(
    /*turbopackIgnore: true*/ metaPath(input.surveyId, fileId),
    JSON.stringify(meta, null, 2),
    "utf8",
  );

  return {
    fileId: meta.fileId,
    originalName: meta.originalName,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
  };
}

export function readSurveyUploadMeta(
  surveyId: string,
  fileId: string,
): StoredUploadMeta | null {
  assertSafeFileId(fileId);
  const filePath = metaPath(surveyId, fileId);
  if (!existsSync(/*turbopackIgnore: true*/ filePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      readFileSync(/*turbopackIgnore: true*/ filePath, "utf8"),
    ) as StoredUploadMeta;
    if (parsed.surveyId !== surveyId || parsed.fileId !== fileId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function openSurveyUploadStream(
  surveyId: string,
  fileId: string,
): { meta: StoredUploadMeta; stream: Readable } | null {
  const meta = readSurveyUploadMeta(surveyId, fileId);
  if (!meta) {
    return null;
  }
  const binaryPath = path.join(surveyDir(surveyId), meta.storedName);
  if (!existsSync(/*turbopackIgnore: true*/ binaryPath)) {
    return null;
  }
  // Prevent path escape even if storedName were ever tampered.
  const resolved = path.resolve(binaryPath);
  const root = path.resolve(surveyDir(surveyId));
  if (!resolved.startsWith(root + path.sep)) {
    return null;
  }
  return {
    meta,
    stream: createReadStream(/*turbopackIgnore: true*/ resolved),
  };
}

export function surveyUploadExists(surveyId: string, fileId: string): boolean {
  return readSurveyUploadMeta(surveyId, fileId) != null;
}

export function deleteSurveyUpload(surveyId: string, fileId: string): void {
  assertSafeFileId(fileId);
  const meta = readSurveyUploadMeta(surveyId, fileId);
  if (!meta) {
    return;
  }
  const binaryPath = path.join(surveyDir(surveyId), meta.storedName);
  rmSync(/*turbopackIgnore: true*/ binaryPath, { force: true });
  rmSync(/*turbopackIgnore: true*/ metaPath(surveyId, fileId), { force: true });
}

export function deleteSurveyUploads(surveyId: string): void {
  rmSync(/*turbopackIgnore: true*/ surveyDir(surveyId), { recursive: true, force: true });
}
