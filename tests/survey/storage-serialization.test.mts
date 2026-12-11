import test from "node:test";
import assert from "node:assert/strict";
import {
  answerToSheetCell,
  buildHeaderRow,
  responseToRow,
  rowToResponse,
  sanitizeSheetTitle,
  sheetCellToAnswer,
} from "../../lib/survey/storage/serialization";
import { createGoogleSheetsResponseStorage } from "../../lib/survey/storage/google-sheets";

test("sanitizeSheetTitle removes invalid characters", () => {
  assert.equal(sanitizeSheetTitle("demo:survey/[1]"), "demo_survey__1_");
});

test("sheet answer serialization roundtrips arrays and numbers", () => {
  assert.equal(answerToSheetCell(["a", "b"]), '["a","b"]');
  assert.deepEqual(sheetCellToAnswer('["a","b"]'), ["a", "b"]);
  assert.equal(sheetCellToAnswer("12"), 12);
});

test("row serialization preserves response metadata and answers", () => {
  const headers = buildHeaderRow(["q1_role", "q2_experience_years"]);
  const record = {
    id: "resp-1",
    surveyId: "demo-survey",
    submittedAt: "2026-01-01T00:10:00.000Z",
    startedAt: "2026-01-01T00:00:00.000Z",
    durationMs: 600_000,
    mode: "all" as const,
    excluded: false,
    pilot: true,
    device: "mobile" as const,
    answers: {
      q1_role: "Researcher",
      q2_experience_years: 4,
    },
  };
  const row = responseToRow(record, ["q1_role", "q2_experience_years"]);
  const parsed = rowToResponse("demo-survey", headers, row);
  assert.deepEqual(parsed, record);
});

test("google sheets provider appends and lists with injected API client", async () => {
  const sheets = new Map<string, string[][]>();

  const api = {
    async getValues(range: string): Promise<string[][]> {
      const title = range.split("!")[0] ?? "";
      return sheets.get(title) ?? [];
    },
    async updateValues(range: string, values: string[][]): Promise<void> {
      const title = range.split("!")[0] ?? "";
      const existing = sheets.get(title) ?? [];
      if (range.endsWith("A1") || range.includes("!A1")) {
        sheets.set(title, values);
        return;
      }
      sheets.set(title, [...existing, ...values]);
    },
    async appendValues(range: string, values: string[][]): Promise<void> {
      const title = range.split("!")[0] ?? "";
      const existing = sheets.get(title) ?? [];
      sheets.set(title, [...existing, ...values]);
    },
    async getSheetTitles(): Promise<string[]> {
      return [...sheets.keys()];
    },
    async createSheet(title: string): Promise<void> {
      if (!sheets.has(title)) {
        sheets.set(title, []);
      }
    },
  };

  const provider = createGoogleSheetsResponseStorage(api);
  const created = await provider.create({
    surveyId: "demo-survey",
    mode: "single",
    questionIds: ["q1_role", "q4_confidence"],
    answers: { q1_role: "Student", q4_confidence: 2 },
  });

  const listed = await provider.list("demo-survey");
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.id, created.id);
  assert.equal(listed[0]?.answers.q1_role, "Student");
  assert.equal(await provider.count("demo-survey"), 1);
  assert.ok(await provider.getById("demo-survey", created.id));
});
