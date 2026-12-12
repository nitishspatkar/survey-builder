import type { PresentationMode } from "../catalog";
import type { SurveyAnswers } from "../runtime";
import type { SurveyResponseRecord } from "./types";

export const META_HEADERS = [
  "response_id",
  "submitted_at",
  "started_at",
  "duration_ms",
  "mode",
  "excluded",
  "pilot",
  "device",
  "staff_test",
  "submit_token_hash",
] as const;

export function sanitizeSheetTitle(surveyId: string): string {
  return surveyId.replace(/[:\\/?*[\]]/g, "_").slice(0, 100) || "survey";
}

export function answerToSheetCell(value: unknown): string {
  if (value == null) {
    return "";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function sheetCellToAnswer(raw: string): string | number | string[] {
  if (raw === "") {
    return "";
  }
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    return Number(raw);
  }
  if (raw.startsWith("[") || raw.startsWith("{")) {
    try {
      return JSON.parse(raw) as string | string[];
    } catch {
      return raw;
    }
  }
  return raw;
}

export function buildHeaderRow(questionIds: string[]): string[] {
  return [...META_HEADERS, ...questionIds];
}

export function responseToRow(
  record: SurveyResponseRecord,
  questionIds: string[],
): string[] {
  return [
    record.id,
    record.submittedAt,
    record.startedAt ?? "",
    record.durationMs != null ? String(record.durationMs) : "",
    record.mode,
    record.excluded ? "1" : "0",
    record.pilot ? "1" : "0",
    record.device ?? "",
    record.staffTest ? "1" : "0",
    record.submitTokenHash ?? "",
    ...questionIds.map((id) => answerToSheetCell(record.answers[id])),
  ];
}

export function rowToResponse(
  surveyId: string,
  headers: string[],
  row: string[],
): SurveyResponseRecord | null {
  const indexed = new Map<string, string>();
  headers.forEach((header, idx) => {
    indexed.set(header, row[idx] ?? "");
  });

  const id = indexed.get("response_id")?.trim() ?? "";
  const submittedAt = indexed.get("submitted_at")?.trim() ?? "";
  const modeRaw = indexed.get("mode")?.trim() ?? "all";
  if (!id || !submittedAt) {
    return null;
  }

  const mode: PresentationMode =
    modeRaw === "single" || modeRaw === "section" ? modeRaw : "all";
  const excludedRaw = indexed.get("excluded")?.trim() ?? "0";
  const excluded = excludedRaw === "1" || excludedRaw.toLowerCase() === "true";
  const pilotRaw = indexed.get("pilot")?.trim() ?? "0";
  const pilot = pilotRaw === "1" || pilotRaw.toLowerCase() === "true";
  const deviceRaw = indexed.get("device")?.trim() ?? "";
  const device =
    deviceRaw === "mobile" || deviceRaw === "desktop" ? deviceRaw : undefined;
  const staffRaw = indexed.get("staff_test")?.trim() ?? "0";
  const staffTest = staffRaw === "1" || staffRaw.toLowerCase() === "true";
  const submitTokenHash = indexed.get("submit_token_hash")?.trim() || undefined;
  const startedAt = indexed.get("started_at")?.trim() || undefined;
  const durationRaw = indexed.get("duration_ms")?.trim() ?? "";
  const durationParsed = durationRaw === "" ? undefined : Number(durationRaw);
  const durationMs =
    durationParsed != null && Number.isFinite(durationParsed) ? durationParsed : undefined;
  const answers: SurveyAnswers = {};
  for (const [header, value] of indexed.entries()) {
    if ((META_HEADERS as readonly string[]).includes(header)) {
      continue;
    }
    answers[header] = sheetCellToAnswer(value);
  }

  return {
    id,
    surveyId,
    submittedAt,
    startedAt,
    durationMs,
    mode,
    excluded,
    pilot,
    device,
    ...(staffTest ? { staffTest: true } : {}),
    ...(submitTokenHash ? { submitTokenHash } : {}),
    answers,
  };
}
