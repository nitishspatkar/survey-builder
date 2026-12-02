import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { validateUploadBuffer } from "../../lib/survey/uploads/validate-file";
import {
  deleteSurveyUpload,
  readSurveyUploadMeta,
  storeSurveyUpload,
  surveyUploadExists,
} from "../../lib/survey/uploads/storage";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("validateUploadBuffer accepts PNG and rejects executables", () => {
  const ok = validateUploadBuffer({
    buffer: PNG_1X1,
    originalName: "shot.png",
    declaredMime: "image/png",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.mimeType, "image/png");
  }

  const bad = validateUploadBuffer({
    buffer: Buffer.from("MZ fake exe"),
    originalName: "malware.exe",
    declaredMime: "application/octet-stream",
  });
  assert.equal(bad.ok, false);
});

test("validateUploadBuffer accepts PDF magic bytes", () => {
  const pdf = Buffer.from("%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
  const result = validateUploadBuffer({
    buffer: pdf,
    originalName: "notes.pdf",
    declaredMime: "application/pdf",
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.mimeType, "application/pdf");
  }
});

test("storeSurveyUpload persists and can be deleted", () => {
  const previous = process.cwd();
  const dir = mkdtempSync(path.join(tmpdir(), "survey-uploads-"));
  try {
    process.chdir(dir);
    const stored = storeSurveyUpload({
      surveyId: "demo-survey",
      buffer: PNG_1X1,
      originalName: "artifact.png",
      declaredMime: "image/png",
    });
    assert.ok(stored.fileId);
    assert.equal(surveyUploadExists("demo-survey", stored.fileId), true);
    const meta = readSurveyUploadMeta("demo-survey", stored.fileId);
    assert.equal(meta?.originalName, "artifact.png");
    assert.equal(meta?.mimeType, "image/png");

    deleteSurveyUpload("demo-survey", stored.fileId);
    assert.equal(surveyUploadExists("demo-survey", stored.fileId), false);
  } finally {
    process.chdir(previous);
    rmSync(dir, { recursive: true, force: true });
  }
});
