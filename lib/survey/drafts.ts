import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AnswerValue } from "./branching";
import type { PresentationMode } from "./catalog";
import type { ClientDeviceClass } from "./client-draft";
import { DRAFT_TTL_MS, isDraftExpired } from "./draft-retention";

export { reconcileDraftAnswers } from "./draft-reconcile";

/**
 * Server-side in-progress drafts. Durable across restarts and revisits.
 * Kept out of exports/analysis until the participant submits.
 */

export { DRAFT_TTL_MS } from "./draft-retention";

export type SurveyProgressDraft = {
  version: 1;
  surveyId: string;
  attemptId: string;
  structureKey: string;
  mode: PresentationMode;
  step: "questions" | "review";
  answers: Record<string, AnswerValue>;
  rankingConfirmed: Record<string, boolean>;
  currentId: string | null;
  history: string[];
  sectionIndex: number;
  sectionHistory: number[];
  startedAt: string | null;
  device?: ClientDeviceClass;
  updatedAt: string;
};

type DraftStore = Map<string, SurveyProgressDraft>; // key = `${surveyId}::${attemptId}`

const STORE_KEY = "__surveyBuilderDraftsStore__";
const LOADED_KEY = "__surveyBuilderDraftsLoaded__";
const TIMER_KEY = "__surveyBuilderDraftsTimer__";

type GlobalState = typeof globalThis & {
  [STORE_KEY]?: DraftStore;
  [LOADED_KEY]?: boolean;
  [TIMER_KEY]?: ReturnType<typeof setTimeout> | null;
};

function draftKey(surveyId: string, attemptId: string): string {
  return `${surveyId}::${attemptId}`;
}

function resolveDraftsFilePath(): string {
  return (
    process.env.SURVEY_DRAFTS_FILE?.trim() ||
    path.join(process.cwd(), "data", "survey-drafts.json")
  );
}

function persistenceEnabled(): boolean {
  return process.env.SURVEY_DRAFTS_PERSIST !== "0";
}

function isDraft(value: unknown): value is SurveyProgressDraft {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<SurveyProgressDraft>;
  return (
    candidate.version === 1 &&
    typeof candidate.surveyId === "string" &&
    typeof candidate.attemptId === "string" &&
    typeof candidate.structureKey === "string" &&
    typeof candidate.answers === "object" &&
    candidate.answers != null
  );
}

function getStore(): DraftStore {
  const globalState = globalThis as GlobalState;
  if (!globalState[STORE_KEY]) {
    globalState[STORE_KEY] = new Map();
  }
  if (!globalState[LOADED_KEY]) {
    globalState[LOADED_KEY] = true;
    if (persistenceEnabled()) {
      try {
        const raw = readFileSync(/*turbopackIgnore: true*/ resolveDraftsFilePath(), "utf8");
        const parsed: unknown = JSON.parse(raw);
        const drafts =
          parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { drafts?: unknown }).drafts)
            ? ((parsed as { drafts: unknown[] }).drafts as unknown[])
            : [];
        const now = Date.now();
        let droppedExpired = false;
        for (const item of drafts) {
          if (!isDraft(item)) {
            continue;
          }
          if (isDraftExpired(item.updatedAt, now)) {
            droppedExpired = true;
            continue;
          }
          globalState[STORE_KEY].set(draftKey(item.surveyId, item.attemptId), item);
        }
        if (droppedExpired) {
          persistSoon();
        }
      } catch {
        // Missing/corrupt: empty.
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
  const filePath = resolveDraftsFilePath();
  try {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    writeFileSync(
      /*turbopackIgnore: true*/ tempPath,
      JSON.stringify({ version: 1, drafts: [...getStore().values()] }, null, 2),
      "utf8",
    );
    renameSync(/*turbopackIgnore: true*/ tempPath, filePath);
  } catch {
    // Best-effort.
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
  }, 500);
  timer.unref?.();
  globalState[TIMER_KEY] = timer;
}

export function resetDraftsForTests(): void {
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  globalState[STORE_KEY] = new Map();
  globalState[LOADED_KEY] = true;
}

export function saveSurveyDraft(
  draft: Omit<SurveyProgressDraft, "version" | "updatedAt"> & {
    updatedAt?: string;
  },
): SurveyProgressDraft {
  const record: SurveyProgressDraft = {
    ...draft,
    version: 1,
    updatedAt: draft.updatedAt ?? new Date().toISOString(),
  };
  getStore().set(draftKey(record.surveyId, record.attemptId), record);
  persistSoon();
  return record;
}

export function getSurveyDraft(
  surveyId: string,
  attemptId: string,
): SurveyProgressDraft | null {
  const draft = getStore().get(draftKey(surveyId, attemptId)) ?? null;
  if (!draft) {
    return null;
  }
  if (isDraftExpired(draft.updatedAt)) {
    getStore().delete(draftKey(surveyId, attemptId));
    persistSoon();
    return null;
  }
  return { ...draft, answers: { ...draft.answers } };
}

export function deleteSurveyDraft(surveyId: string, attemptId: string): boolean {
  const removed = getStore().delete(draftKey(surveyId, attemptId));
  if (removed) {
    persistSoon();
  }
  return removed;
}

export function deleteSurveyDraftsForSurvey(surveyId: string): void {
  const store = getStore();
  let changed = false;
  for (const key of [...store.keys()]) {
    if (key.startsWith(`${surveyId}::`)) {
      store.delete(key);
      changed = true;
    }
  }
  if (changed) {
    persistSoon();
  }
}
