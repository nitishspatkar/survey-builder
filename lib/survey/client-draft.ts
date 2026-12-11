import type { PresentationMode } from "./catalog";
import type { AnswerValue } from "./branching";

/**
 * Browser-only progress draft. Answers stay on the participant's device until
 * final submit — the server never sees them for abandonment analysis.
 */

export type ClientDeviceClass = "mobile" | "desktop";

export type SurveyClientDraft = {
  version: 1;
  surveyId: string;
  /** Fingerprint of question ids so we discard drafts after structure edits. */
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

export function readSurveyClientDraft(
  surveyId: string,
  structureKey: string,
): SurveyClientDraft | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(storageKey(surveyId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as SurveyClientDraft;
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.surveyId !== surveyId ||
      parsed.structureKey !== structureKey
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeSurveyClientDraft(draft: SurveyClientDraft): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(storageKey(draft.surveyId), JSON.stringify(draft));
  } catch {
    // Quota / private mode — ignore; draft is best-effort.
  }
}

export function clearSurveyClientDraft(surveyId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(storageKey(surveyId));
  } catch {
    // Ignore.
  }
}
