import { randomUUID } from "node:crypto";
import { computeDurationMs } from "../timing";
import type {
  CreateSurveyResponseInput,
  ResponseStorageProvider,
  SurveyResponseRecord,
} from "./types";

type ResponseStore = Map<string, SurveyResponseRecord[]>;

const STORE_KEY = "__surveyBuilderResponsesStore__";

function getStore(): ResponseStore {
  const globalState = globalThis as typeof globalThis & {
    [STORE_KEY]?: ResponseStore;
  };
  if (!globalState[STORE_KEY]) {
    globalState[STORE_KEY] = new Map<string, SurveyResponseRecord[]>();
  }
  return globalState[STORE_KEY];
}

export function createMemoryResponseStorage(): ResponseStorageProvider {
  return {
    name: "memory",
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
      const existing = store.get(input.surveyId) ?? [];
      store.set(input.surveyId, [record, ...existing]);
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
      return true;
    },
  };
}
