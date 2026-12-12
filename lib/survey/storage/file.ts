import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { computeDurationMs } from "../timing";
import type {
  CreateSurveyResponseInput,
  ResponseStorageProvider,
  SurveyResponseRecord,
} from "./types";

type FileSnapshot = {
  version: 1;
  responses: SurveyResponseRecord[];
};

const STORE_KEY = "__surveyBuilderFileResponsesStore__";
const LOADED_KEY = "__surveyBuilderFileResponsesLoaded__";
const TIMER_KEY = "__surveyBuilderFileResponsesTimer__";

type GlobalState = typeof globalThis & {
  [STORE_KEY]?: Map<string, SurveyResponseRecord[]>;
  [LOADED_KEY]?: boolean;
  [TIMER_KEY]?: ReturnType<typeof setTimeout> | null;
};

function resolveResponsesFilePath(): string {
  return (
    process.env.SURVEY_RESPONSES_FILE?.trim() ||
    path.join(process.cwd(), "data", "survey-responses.json")
  );
}

function persistenceEnabled(): boolean {
  return process.env.SURVEY_RESPONSES_PERSIST !== "0";
}

function isResponseRecord(value: unknown): value is SurveyResponseRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<SurveyResponseRecord>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.surveyId === "string" &&
    typeof candidate.submittedAt === "string" &&
    typeof candidate.answers === "object" &&
    candidate.answers != null
  );
}

function getStore(): Map<string, SurveyResponseRecord[]> {
  const globalState = globalThis as GlobalState;
  if (!globalState[STORE_KEY]) {
    globalState[STORE_KEY] = new Map();
  }
  if (!globalState[LOADED_KEY]) {
    globalState[LOADED_KEY] = true;
    if (persistenceEnabled()) {
      try {
        const raw = readFileSync(
          /*turbopackIgnore: true*/ resolveResponsesFilePath(),
          "utf8",
        );
        const parsed: unknown = JSON.parse(raw);
        const list =
          parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as FileSnapshot).responses)
            ? (parsed as FileSnapshot).responses
            : [];
        for (const item of list) {
          if (!isResponseRecord(item)) {
            continue;
          }
          const bucket = globalState[STORE_KEY].get(item.surveyId) ?? [];
          bucket.push(item);
          globalState[STORE_KEY].set(item.surveyId, bucket);
        }
      } catch {
        // Missing/corrupt file: start empty.
      }
    }
  }
  return globalState[STORE_KEY];
}

function flushToDisk(): void {
  if (!persistenceEnabled()) {
    return;
  }
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  const filePath = resolveResponsesFilePath();
  const responses = [...getStore().values()].flat();
  try {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    const snapshot: FileSnapshot = { version: 1, responses };
    writeFileSync(
      /*turbopackIgnore: true*/ tempPath,
      JSON.stringify(snapshot, null, 2),
      "utf8",
    );
    renameSync(/*turbopackIgnore: true*/ tempPath, filePath);
  } catch {
    // Response persistence must not crash the survey flow.
  }
}

function persistSoon(): void {
  if (!persistenceEnabled()) {
    return;
  }
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    return;
  }
  const timer = setTimeout(() => {
    globalState[TIMER_KEY] = null;
    flushToDisk();
  }, 400);
  timer.unref?.();
  globalState[TIMER_KEY] = timer;
}

export function flushResponsesToDisk(): void {
  flushToDisk();
}

export function resetFileResponseStorageForTests(): void {
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  globalState[STORE_KEY] = new Map();
  globalState[LOADED_KEY] = true;
}

export function createFileResponseStorage(): ResponseStorageProvider {
  return {
    name: "file",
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
      const store = getStore();
      store.set(input.surveyId, [record, ...(store.get(input.surveyId) ?? [])]);
      persistSoon();
      return record;
    },
    async list(surveyId: string): Promise<SurveyResponseRecord[]> {
      return [...(getStore().get(surveyId) ?? [])];
    },
    async count(surveyId: string): Promise<number> {
      return getStore().get(surveyId)?.length ?? 0;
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
      const store = getStore();
      const existing = store.get(surveyId) ?? [];
      const index = existing.findIndex((response) => response.id === responseId);
      if (index < 0) {
        return null;
      }
      const next: SurveyResponseRecord = {
        ...existing[index],
        excluded: patch.excluded ?? existing[index].excluded,
      };
      const copy = [...existing];
      copy[index] = next;
      store.set(surveyId, copy);
      persistSoon();
      return next;
    },
    async delete(surveyId: string, responseId: string): Promise<boolean> {
      const store = getStore();
      const existing = store.get(surveyId) ?? [];
      const next = existing.filter((response) => response.id !== responseId);
      if (next.length === existing.length) {
        return false;
      }
      store.set(surveyId, next);
      persistSoon();
      return true;
    },
  };
}
