import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PresentationMode } from "./catalog";
import type { ClientDeviceClass } from "./client-draft";
import { deleteSurveyDraft } from "./drafts";

/**
 * Survey attempts track who *started* a survey (passed the welcome/consent screen)
 * and how far they got — never their answers. They are stored separately from
 * responses so analysis, quotas and exports keep using completed responses only.
 */

/** Minutes of inactivity after which an unfinished attempt counts as abandoned. */
export const ABANDON_AFTER_MS = 30 * 60 * 1000;

export type SurveyAttemptRecord = {
  id: string;
  surveyId: string;
  startedAt: string;
  lastActivityAt: string;
  /** Furthest question reached (by survey order). No answers are stored. */
  lastQuestionId?: string;
  mode: PresentationMode;
  pilot: boolean;
  /** Best-effort mobile vs desktop classification from the participant browser. */
  device?: ClientDeviceClass;
  /** Set when the participant started via a personalized pilot invite link. */
  pilotInviteId?: string;
  /** Email from the pilot invite (for researcher dashboards; not shown to participants). */
  pilotInviteEmail?: string;
  /** Admin or collaborator test on the real participant page. */
  staffTest?: boolean;
  /** Hash of the secret returned to the participant browser for this attempt. */
  accessSecretHash?: string;
  completedAt?: string;
  responseId?: string;
};

export function hashAttemptSecret(secret: string): string {
  return createHash("sha256").update(secret.trim()).digest("hex");
}

export function attemptSecretMatches(
  attempt: SurveyAttemptRecord,
  secret: string | null | undefined,
): boolean {
  if (!attempt.accessSecretHash) {
    return true;
  }
  const given = secret?.trim() ?? "";
  if (!given) {
    return false;
  }
  return hashAttemptSecret(given) === attempt.accessSecretHash;
}

export type AttemptStatus = "completed" | "in_progress" | "abandoned";

export function getAttemptStatus(
  attempt: SurveyAttemptRecord,
  now: number = Date.now(),
): AttemptStatus {
  if (attempt.completedAt) {
    return "completed";
  }
  const last = Date.parse(attempt.lastActivityAt);
  if (!Number.isFinite(last)) {
    return "abandoned";
  }
  return now - last >= ABANDON_AFTER_MS ? "abandoned" : "in_progress";
}

type AttemptStore = Map<string, SurveyAttemptRecord[]>;

const STORE_KEY = "__surveyBuilderAttemptsStore__";
const LOADED_KEY = "__surveyBuilderAttemptsLoaded__";
const TIMER_KEY = "__surveyBuilderAttemptsTimer__";

type GlobalState = typeof globalThis & {
  [STORE_KEY]?: AttemptStore;
  [LOADED_KEY]?: boolean;
  [TIMER_KEY]?: ReturnType<typeof setTimeout> | null;
};

function persistenceEnabled(): boolean {
  return process.env.SURVEY_ATTEMPTS_PERSIST !== "0";
}

function resolveAttemptsFilePath(): string {
  return (
    process.env.SURVEY_ATTEMPTS_FILE?.trim() ||
    path.join(process.cwd(), "data", "survey-attempts.json")
  );
}

function isAttemptRecord(value: unknown): value is SurveyAttemptRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<SurveyAttemptRecord>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.surveyId === "string" &&
    typeof candidate.startedAt === "string" &&
    typeof candidate.lastActivityAt === "string"
  );
}

function loadFromDisk(store: AttemptStore): void {
  try {
    const raw = readFileSync(/*turbopackIgnore: true*/ resolveAttemptsFilePath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    const attempts =
      parsed && typeof parsed === "object" && Array.isArray((parsed as { attempts?: unknown }).attempts)
        ? ((parsed as { attempts: unknown[] }).attempts as unknown[])
        : [];
    for (const item of attempts) {
      if (!isAttemptRecord(item)) {
        continue;
      }
      const list = store.get(item.surveyId) ?? [];
      list.push({
        ...item,
        mode:
          item.mode === "single" || item.mode === "section" ? item.mode : "all",
        pilot: Boolean(item.pilot),
      });
      store.set(item.surveyId, list);
    }
  } catch {
    // Missing/corrupt file: start empty.
  }
}

function getStore(): AttemptStore {
  const globalState = globalThis as GlobalState;
  if (!globalState[STORE_KEY]) {
    globalState[STORE_KEY] = new Map();
  }
  if (!globalState[LOADED_KEY]) {
    globalState[LOADED_KEY] = true;
    if (persistenceEnabled()) {
      loadFromDisk(globalState[STORE_KEY]);
    }
  }
  return globalState[STORE_KEY];
}

export function flushAttemptsToDisk(): void {
  if (!persistenceEnabled()) {
    return;
  }
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  const filePath = resolveAttemptsFilePath();
  const attempts = [...getStore().values()].flat();
  try {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    writeFileSync(
      /*turbopackIgnore: true*/ tempPath,
      JSON.stringify({ version: 1, attempts }),
      "utf8",
    );
    renameSync(/*turbopackIgnore: true*/ tempPath, filePath);
  } catch {
    // Attempt tracking must never break the survey flow.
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
    flushAttemptsToDisk();
  }, 750);
  timer.unref?.();
  globalState[TIMER_KEY] = timer;
}

export function resetAttemptsForTests(): void {
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  globalState[STORE_KEY] = new Map();
  globalState[LOADED_KEY] = true;
}

export function startSurveyAttempt(input: {
  surveyId: string;
  mode: PresentationMode;
  pilot: boolean;
  device?: ClientDeviceClass;
  pilotInviteId?: string;
  pilotInviteEmail?: string;
  staffTest?: boolean;
  now?: Date;
}): SurveyAttemptRecord & { accessSecret: string } {
  const stamp = (input.now ?? new Date()).toISOString();
  const accessSecret = randomBytes(24).toString("base64url");
  const record: SurveyAttemptRecord = {
    id: randomUUID(),
    surveyId: input.surveyId,
    startedAt: stamp,
    lastActivityAt: stamp,
    mode: input.mode,
    pilot: input.pilot,
    device: input.device === "mobile" || input.device === "desktop" ? input.device : undefined,
    pilotInviteId: input.pilotInviteId?.trim() || undefined,
    pilotInviteEmail: input.pilotInviteEmail?.trim().toLowerCase() || undefined,
    staffTest: Boolean(input.staffTest),
    accessSecretHash: hashAttemptSecret(accessSecret),
  };
  const store = getStore();
  store.set(input.surveyId, [...(store.get(input.surveyId) ?? []), record]);
  persistSoon();
  return { ...record, accessSecret };
}

export function touchSurveyAttempt(input: {
  surveyId: string;
  attemptId: string;
  /** Survey question ids in order, used to keep the furthest question reached. */
  questionIds: string[];
  lastQuestionId?: string;
  now?: Date;
}): SurveyAttemptRecord | null {
  const attempt = findAttempt(input.surveyId, input.attemptId);
  if (!attempt || attempt.completedAt) {
    return attempt;
  }
  attempt.lastActivityAt = (input.now ?? new Date()).toISOString();
  const next = input.lastQuestionId;
  if (next && input.questionIds.includes(next)) {
    const nextIndex = input.questionIds.indexOf(next);
    const currentIndex = attempt.lastQuestionId
      ? input.questionIds.indexOf(attempt.lastQuestionId)
      : -1;
    if (nextIndex >= currentIndex) {
      attempt.lastQuestionId = next;
    }
  }
  persistSoon();
  return attempt;
}

export function completeSurveyAttempt(input: {
  surveyId: string;
  attemptId: string;
  responseId: string;
  now?: Date;
}): SurveyAttemptRecord | null {
  const attempt = findAttempt(input.surveyId, input.attemptId);
  if (!attempt) {
    return null;
  }
  const stamp = (input.now ?? new Date()).toISOString();
  attempt.completedAt = stamp;
  attempt.lastActivityAt = stamp;
  attempt.responseId = input.responseId;
  deleteSurveyDraft(input.surveyId, input.attemptId);
  persistSoon();
  return attempt;
}

function findAttempt(surveyId: string, attemptId: string): SurveyAttemptRecord | null {
  return getStore().get(surveyId)?.find((item) => item.id === attemptId) ?? null;
}

export function getSurveyAttempt(
  surveyId: string,
  attemptId: string,
): SurveyAttemptRecord | null {
  return findAttempt(surveyId, attemptId);
}

export function listSurveyAttempts(surveyId: string): SurveyAttemptRecord[] {
  return (getStore().get(surveyId) ?? []).map((item) => ({ ...item }));
}

export function deleteSurveyAttempts(surveyId: string): void {
  const store = getStore();
  if (store.delete(surveyId)) {
    persistSoon();
  }
}
