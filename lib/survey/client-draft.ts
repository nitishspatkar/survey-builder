import type { PresentationMode } from "./catalog";
import type { AnswerValue } from "./branching";
import { reconcileDraftAnswers } from "./draft-reconcile";
import { isDraftExpired } from "./draft-retention";

/**
 * Local progress cache (localStorage). Server drafts are the durable source of
 * truth; this helps survive brief offline moments and speeds up first paint.
 */

export type ClientDeviceClass = "mobile" | "desktop";

export type SurveyClientDraft = {
  version: 1;
  surveyId: string;
  /** Fingerprint of question ids when the draft was last saved. */
  structureKey: string;
  mode: PresentationMode;
  step: "welcome" | "questions" | "review";
  answers: Record<string, AnswerValue>;
  rankingConfirmed: Record<string, boolean>;
  currentId: string | null;
  history: string[];
  sectionIndex: number;
  sectionHistory: number[];
  startedAt: string | null;
  attemptId: string | null;
  device: ClientDeviceClass;
  updatedAt: string;
};

function storageKey(surveyId: string): string {
  return `gitter.survey-draft.${surveyId}`;
}

function attemptKey(surveyId: string): string {
  return `gitter.survey-attempt.${surveyId}`;
}

function attemptSecretKey(surveyId: string): string {
  return `gitter.survey-attempt-secret.${surveyId}`;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function structureKeyForQuestions(questionIds: string[]): string {
  return questionIds.join("|");
}

export function detectClientDevice(): ClientDeviceClass {
  if (typeof window === "undefined") {
    return "desktop";
  }
  try {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const narrow = window.matchMedia("(max-width: 768px)").matches;
    const ua = navigator.userAgent || "";
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    return coarse || narrow || uaMobile ? "mobile" : "desktop";
  } catch {
    return "desktop";
  }
}

export function readStoredAttemptId(surveyId: string): string | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    return storage.getItem(attemptKey(surveyId));
  } catch {
    return null;
  }
}

export function writeStoredAttemptId(surveyId: string, attemptId: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(attemptKey(surveyId), attemptId);
  } catch {
    // Ignore.
  }
}

export function clearStoredAttemptId(surveyId: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(attemptKey(surveyId));
    storage.removeItem(attemptSecretKey(surveyId));
  } catch {
    // Ignore.
  }
}

export function readStoredAttemptSecret(surveyId: string): string | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    return storage.getItem(attemptSecretKey(surveyId));
  } catch {
    return null;
  }
}

export function writeStoredAttemptSecret(surveyId: string, secret: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(attemptSecretKey(surveyId), secret);
  } catch {
    // Ignore.
  }
}

export function readSurveyClientDraft(
  surveyId: string,
  questionIds: string[],
): { draft: SurveyClientDraft; structureChanged: boolean } | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(storageKey(surveyId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as SurveyClientDraft;
    if (!parsed || parsed.version !== 1 || parsed.surveyId !== surveyId) {
      return null;
    }
    if (isDraftExpired(parsed.updatedAt)) {
      clearSurveyClientDraft(surveyId);
      return null;
    }
    const currentKey = structureKeyForQuestions(questionIds);
    const reconciled = reconcileDraftAnswers(parsed.answers ?? {}, questionIds);
    return {
      draft: {
        ...parsed,
        structureKey: currentKey,
        answers: reconciled.answers,
        rankingConfirmed: Object.fromEntries(
          Object.entries(parsed.rankingConfirmed ?? {}).filter(([id]) =>
            questionIds.includes(id),
          ),
        ),
      },
      structureChanged: parsed.structureKey !== currentKey,
    };
  } catch {
    return null;
  }
}

export function writeSurveyClientDraft(draft: SurveyClientDraft): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(storageKey(draft.surveyId), JSON.stringify(draft));
    if (draft.attemptId) {
      storage.setItem(attemptKey(draft.surveyId), draft.attemptId);
    }
  } catch {
    // Quota / private mode — ignore.
  }
}

function submittedKey(surveyId: string): string {
  return `gitter.survey-submitted.${surveyId}`;
}

function submitTokenKey(surveyId: string): string {
  return `gitter.survey-submit-token.${surveyId}`;
}

export function readBrowserSubmitToken(surveyId: string): string | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    return storage.getItem(submitTokenKey(surveyId));
  } catch {
    return null;
  }
}

export function writeBrowserSubmitToken(surveyId: string, token: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(submitTokenKey(surveyId), token);
  } catch {
    // Ignore.
  }
}

export function readBrowserSubmitted(surveyId: string): boolean {
  const storage = getStorage();
  if (!storage) {
    return false;
  }
  try {
    return storage.getItem(submittedKey(surveyId)) === "1";
  } catch {
    return false;
  }
}

export function writeBrowserSubmitted(surveyId: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(submittedKey(surveyId), "1");
  } catch {
    // Ignore.
  }
}

export function clearSurveyClientDraft(surveyId: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(storageKey(surveyId));
    storage.removeItem(attemptKey(surveyId));
  } catch {
    // Ignore.
  }
}
