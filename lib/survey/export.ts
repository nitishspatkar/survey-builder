import * as XLSX from "xlsx";
import type { SurveyQuestion, SurveyRecord } from "./catalog";
import type { SurveyResponseRecord } from "./responses";
import { formatDurationMinutes } from "./timing";
import { isFileUploadAnswer } from "./uploads/constants";

export type ExportOptions = {
  format: "csv" | "xlsx";
  multiChoice: "cols" | "one";
  values: "labels" | "codes";
  labelRow: boolean;
  includeExcluded: boolean;
  run: "all" | "pilot" | "live";
  /** When set, export only this response, including excluded or staff-test rows. */
  responseId?: string;
  /** When set, export only these response ids after the other filters. */
  responseIds?: string[];
};

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "csv",
  multiChoice: "cols",
  values: "labels",
  labelRow: true,
  includeExcluded: false,
  run: "all",
};

type ExportColumn = {
  id: string;
  label: string;
  get: (response: SurveyResponseRecord) => string;
};

function codeOrLabel(
  options: string[],
  value: string,
  mode: ExportOptions["values"],
): string {
  if (mode === "labels") {
    return value;
  }
  const index = options.indexOf(value);
  return index >= 0 ? String(index + 1) : value;
}

function buildColumns(
  survey: SurveyRecord,
  options: ExportOptions,
): ExportColumn[] {
  const columns: ExportColumn[] = [
    {
      id: "response_id",
      label: "Response ID",
      get: (response) => response.id,
    },
    {
      id: "survey_id",
      label: "Survey ID",
      get: (response) => response.surveyId,
    },
    {
      id: "submitted_at",
      label: "Submitted at",
      get: (response) => response.submittedAt,
    },
    {
      id: "started_at",
      label: "Started at",
      get: (response) => response.startedAt ?? "",
    },
    {
      id: "duration_ms",
      label: "Duration (ms)",
      get: (response) =>
        response.durationMs != null ? String(response.durationMs) : "",
    },
    {
      id: "duration_label",
      label: "Duration",
      get: (response) => formatDurationMinutes(response.durationMs),
    },
    {
      id: "mode",
      label: "Mode",
      get: (response) => response.mode,
    },
    {
      id: "pilot",
      label: "Pilot",
      get: (response) => (response.pilot ? "1" : "0"),
    },
    {
      id: "device",
      label: "Device",
      get: (response) => response.device ?? "",
    },
  ];

  for (const question of survey.questions) {
    columns.push(...columnsForQuestion(question, options));
  }

  return columns;
}

function columnsForQuestion(
  question: SurveyQuestion,
  options: ExportOptions,
): ExportColumn[] {
  if (question.type === "single_choice") {
    const cols: ExportColumn[] = [
      {
        id: question.id,
        label: question.prompt,
        get: (response) => {
          const value = response.answers[question.id];
          if (typeof value !== "string" || value === "") {
            return "";
          }
          return codeOrLabel([...question.options, "Other"], value, options.values);
        },
      },
    ];
    if (question.allowOther) {
      cols.push({
        id: `${question.id}_other`,
        label: `${question.prompt} [Other, text]`,
        get: (response) => String(response.answers[`${question.id}__other`] ?? ""),
      });
    }
    return cols;
  }

  if (question.type === "multiple_choice") {
    const cols: ExportColumn[] = [];
    if (options.multiChoice === "cols") {
      for (const [index, option] of question.options.entries()) {
        cols.push({
          id: `${question.id}_${index + 1}`,
          label: `${question.prompt} [${option}]`,
          get: (response) => {
            const value = response.answers[question.id];
            if (!Array.isArray(value)) {
              return "";
            }
            return value.includes(option) ? "1" : "0";
          },
        });
      }
      if (question.allowOther) {
        cols.push({
          id: `${question.id}_other_flag`,
          label: `${question.prompt} [Other]`,
          get: (response) => {
            const value = response.answers[question.id];
            return Array.isArray(value) && value.includes("Other") ? "1" : "0";
          },
        });
      }
    } else {
      cols.push({
        id: question.id,
        label: question.prompt,
        get: (response) => {
          const value = response.answers[question.id];
          if (!Array.isArray(value)) {
            return "";
          }
          return value
            .map((item) =>
              codeOrLabel([...question.options, "Other"], String(item), options.values),
            )
            .join(" | ");
        },
      });
    }
    if (question.allowOther) {
      cols.push({
        id: `${question.id}_other`,
        label: `${question.prompt} [Other, text]`,
        get: (response) => String(response.answers[`${question.id}__other`] ?? ""),
      });
    }
    return cols;
  }

  if (question.type === "ranking") {
    return [
      {
        id: question.id,
        label: question.prompt,
        get: (response) => {
          const value = response.answers[question.id];
          if (!Array.isArray(value)) {
            return "";
          }
          return value
            .map((item, index) => `${index + 1}. ${String(item)}`)
            .join(" | ");
        },
      },
    ];
  }

  if (question.type === "matrix") {
    return question.rows.map((row) => ({
      id: `${question.id}__${row}`,
      label: `${question.prompt} [${row}]`,
      get: (response) => {
        const value = response.answers[question.id];
        if (typeof value !== "object" || value == null || Array.isArray(value)) {
          return "";
        }
        const cell = (value as Record<string, unknown>)[row];
        if (Array.isArray(cell)) {
          return cell.map(String).join(" | ");
        }
        return cell == null ? "" : String(cell);
      },
    }));
  }

  if (question.type === "file_upload") {
    return [
      {
        id: question.id,
        label: question.prompt,
        get: (response) => {
          const value = response.answers[question.id];
          if (!isFileUploadAnswer(value)) {
            return "";
          }
          return value.files
            .map((file) => `${file.originalName} (${file.fileId})`)
            .join(" | ");
        },
      },
    ];
  }

  return [
    {
      id: question.id,
      label: question.prompt,
      get: (response) => {
        const value = response.answers[question.id];
        if (value == null) {
          return "";
        }
        if (typeof value === "string" || typeof value === "number") {
          if (
            options.values === "codes" &&
            question.type === "likert" &&
            typeof value === "number"
          ) {
            return String(value);
          }
          return String(value);
        }
        if (Array.isArray(value)) {
          return value.map(String).join(" | ");
        }
        return JSON.stringify(value);
      },
    },
  ];
}

export function buildExportTable(
  survey: SurveyRecord,
  responses: SurveyResponseRecord[],
  options: Partial<ExportOptions> = {},
): { columns: ExportColumn[]; rows: string[][] } {
  const resolved = { ...DEFAULT_EXPORT_OPTIONS, ...options };
  const filtered = responses.filter((response) => {
    if (resolved.responseId) {
      return response.id === resolved.responseId;
    }
    if (resolved.responseIds && !resolved.responseIds.includes(response.id)) {
      return false;
    }
    if (!resolved.includeExcluded && response.excluded) {
      return false;
    }
    if (response.staffTest) {
      return false;
    }
    if (resolved.run === "pilot") {
      return response.pilot;
    }
    if (resolved.run === "live") {
      return !response.pilot;
    }
    return true;
  });
  const columns = buildColumns(survey, resolved);
  const rows = filtered.map((response) =>
    columns.map((column) => column.get(response)),
  );
  return { columns, rows };
}

function escapeCsvValue(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildCsvExport(
  survey: SurveyRecord,
  responses: SurveyResponseRecord[],
  options: Partial<ExportOptions> = {},
): string {
  const resolved = { ...DEFAULT_EXPORT_OPTIONS, ...options, format: "csv" as const };
  const { columns, rows } = buildExportTable(survey, responses, resolved);
  const lines: string[] = [columns.map((column) => escapeCsvValue(column.id)).join(",")];
  if (resolved.labelRow) {
    lines.push(columns.map((column) => escapeCsvValue(column.label)).join(","));
  }
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvValue(cell)).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function buildXlsxExportBuffer(
  survey: SurveyRecord,
  responses: SurveyResponseRecord[],
  options: Partial<ExportOptions> = {},
): Buffer {
  const resolved = { ...DEFAULT_EXPORT_OPTIONS, ...options, format: "xlsx" as const };
  const { columns, rows } = buildExportTable(survey, responses, resolved);
  const sheetRows: string[][] = [columns.map((column) => column.id)];
  if (resolved.labelRow) {
    sheetRows.push(columns.map((column) => column.label));
  }
  sheetRows.push(...rows);
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
  XLSX.utils.book_append_sheet(workbook, sheet, "responses");
  const arrayBuffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return Buffer.from(arrayBuffer);
}
