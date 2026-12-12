import { randomUUID } from "node:crypto";
import { GoogleAuth, JWT } from "google-auth-library";
import { computeDurationMs } from "../timing";
import {
  buildHeaderRow,
  responseToRow,
  rowToResponse,
  sanitizeSheetTitle,
} from "./serialization";
import type {
  CreateSurveyResponseInput,
  ResponseStorageProvider,
  SurveyResponseRecord,
} from "./types";

type SheetsConfig = {
  spreadsheetId: string;
  clientEmail: string;
  privateKey: string;
};

type SheetsApiClient = {
  getValues(range: string): Promise<string[][]>;
  updateValues(range: string, values: string[][]): Promise<void>;
  appendValues(range: string, values: string[][]): Promise<void>;
  getSheetTitles(): Promise<string[]>;
  createSheet(title: string): Promise<void>;
};

function readSheetsConfig(): SheetsConfig {
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "";
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ?? "";
  const privateKeyRaw = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? "";
  const privateKey = privateKeyRaw.replace(/\\n/g, "\n").trim();

  if (!spreadsheetId || !clientEmail || !privateKey) {
    throw new Error(
      "Google Sheets storage requires GOOGLE_SHEETS_SPREADSHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.",
    );
  }

  return { spreadsheetId, clientEmail, privateKey };
}

async function createAuthClient(config: SheetsConfig): Promise<JWT> {
  const auth = new GoogleAuth({
    credentials: {
      client_email: config.clientEmail,
      private_key: config.privateKey,
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const client = await auth.getClient();
  return client as JWT;
}

function createSheetsApiClient(
  config: SheetsConfig,
  authClient: JWT,
): SheetsApiClient {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}`;

  async function authorizedFetch(url: string, init?: RequestInit): Promise<Response> {
    const headers = await authClient.getRequestHeaders();
    const response = await fetch(url, {
      ...init,
      headers: {
        ...headers,
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Google Sheets API error (${response.status}): ${body}`);
    }
    return response;
  }

  return {
    async getValues(range: string): Promise<string[][]> {
      const url = `${base}/values/${encodeURIComponent(range)}`;
      const response = await authorizedFetch(url);
      const payload = (await response.json()) as { values?: string[][] };
      return payload.values ?? [];
    },
    async updateValues(range: string, values: string[][]): Promise<void> {
      const url = `${base}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;
      await authorizedFetch(url, {
        method: "PUT",
        body: JSON.stringify({ values }),
      });
    },
    async appendValues(range: string, values: string[][]): Promise<void> {
      const url = `${base}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
      await authorizedFetch(url, {
        method: "POST",
        body: JSON.stringify({ values }),
      });
    },
    async getSheetTitles(): Promise<string[]> {
      const url = `${base}?fields=sheets.properties.title`;
      const response = await authorizedFetch(url);
      const payload = (await response.json()) as {
        sheets?: Array<{ properties?: { title?: string } }>;
      };
      return (payload.sheets ?? [])
        .map((sheet) => sheet.properties?.title ?? "")
        .filter(Boolean);
    },
    async createSheet(title: string): Promise<void> {
      await authorizedFetch(`${base}:batchUpdate`, {
        method: "POST",
        body: JSON.stringify({
          requests: [{ addSheet: { properties: { title } } }],
        }),
      });
    },
  };
}

async function ensureSurveySheet(
  api: SheetsApiClient,
  surveyId: string,
  questionIds: string[],
): Promise<string> {
  const title = sanitizeSheetTitle(surveyId);
  const titles = await api.getSheetTitles();
  if (!titles.includes(title)) {
    await api.createSheet(title);
    await api.updateValues(`${title}!A1`, [buildHeaderRow(questionIds)]);
    return title;
  }

  const existing = await api.getValues(`${title}!1:1`);
  if (existing.length === 0 || (existing[0] ?? []).length === 0) {
    await api.updateValues(`${title}!A1`, [buildHeaderRow(questionIds)]);
  }
  return title;
}

export function createGoogleSheetsResponseStorage(
  apiOverride?: SheetsApiClient,
): ResponseStorageProvider {
  async function getApi(): Promise<{ titleFor: (surveyId: string, questionIds: string[]) => Promise<string>; api: SheetsApiClient }> {
    if (apiOverride) {
      return {
        api: apiOverride,
        titleFor: (surveyId, questionIds) => ensureSurveySheet(apiOverride, surveyId, questionIds),
      };
    }
    const config = readSheetsConfig();
    const authClient = await createAuthClient(config);
    const api = createSheetsApiClient(config, authClient);
    return {
      api,
      titleFor: (surveyId, questionIds) => ensureSurveySheet(api, surveyId, questionIds),
    };
  }

  async function rewriteSheet(
    surveyId: string,
    records: SurveyResponseRecord[],
  ): Promise<void> {
    const questionIds = [
      ...new Set(records.flatMap((record) => Object.keys(record.answers))),
    ].sort();
    const { api, titleFor } = await getApi();
    const title = await titleFor(surveyId, questionIds);
    const values = [
      buildHeaderRow(questionIds),
      ...records.map((record) => responseToRow(record, questionIds)),
    ];
    await api.updateValues(`${title}!A1`, values);
  }

  return {
    name: "google_sheets",
    async create(input: CreateSurveyResponseInput): Promise<SurveyResponseRecord> {
      const submittedAt = new Date().toISOString();
      const startedAt = input.startedAt?.trim() || undefined;
      const record: SurveyResponseRecord = {
        id: randomUUID(),
        surveyId: input.surveyId,
        submittedAt,
        startedAt,
        durationMs: computeDurationMs(startedAt, submittedAt),
        answers: input.answers,
        mode: input.mode,
        excluded: false,
        pilot: Boolean(input.pilot),
        device:
          input.device === "mobile" || input.device === "desktop"
            ? input.device
            : undefined,
        staffTest: Boolean(input.staffTest),
        submitTokenHash: input.submitTokenHash?.trim() || undefined,
      };
      const { api, titleFor } = await getApi();
      const title = await titleFor(input.surveyId, input.questionIds);
      await api.appendValues(`${title}!A:A`, [
        responseToRow(record, input.questionIds),
      ]);
      return record;
    },
    async list(surveyId: string): Promise<SurveyResponseRecord[]> {
      const { api, titleFor } = await getApi();
      // Use empty questionIds for ensure; if sheet missing, create with meta headers only.
      const title = await titleFor(surveyId, []);
      const values = await api.getValues(`${title}!A:ZZ`);
      if (values.length <= 1) {
        return [];
      }
      const headers = values[0] ?? [];
      const rows = values.slice(1);
      const records = rows
        .map((row) => rowToResponse(surveyId, headers, row))
        .filter((item): item is SurveyResponseRecord => item !== null);
      return records.reverse();
    },
    async count(surveyId: string): Promise<number> {
      return (await this.list(surveyId)).length;
    },
    async getById(
      surveyId: string,
      responseId: string,
    ): Promise<SurveyResponseRecord | null> {
      return (
        (await this.list(surveyId)).find((response) => response.id === responseId) ??
        null
      );
    },
    async update(
      surveyId: string,
      responseId: string,
      patch: { excluded?: boolean },
    ): Promise<SurveyResponseRecord | null> {
      const listed = await this.list(surveyId);
      const index = listed.findIndex((response) => response.id === responseId);
      if (index < 0) {
        return null;
      }
      const next: SurveyResponseRecord = {
        ...listed[index],
        excluded: patch.excluded ?? listed[index].excluded,
      };
      const copy = [...listed];
      copy[index] = next;
      // Sheets store newest-first in list(); rewrite chronological/create order as reverse.
      await rewriteSheet(surveyId, [...copy].reverse());
      return next;
    },
    async delete(surveyId: string, responseId: string): Promise<boolean> {
      const listed = await this.list(surveyId);
      const next = listed.filter((response) => response.id !== responseId);
      if (next.length === listed.length) {
        return false;
      }
      await rewriteSheet(surveyId, [...next].reverse());
      return true;
    },
  };
}
