import type { AnswerValue } from "./branching";
import type { SurveyQuestion, SurveySection } from "./catalog";
import type { SurveySettings } from "./settings";

export type SectionRevealMode = "inherit" | "all" | "progressive";

function isAnswered(value: AnswerValue): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

export function resolveSectionRevealMode(
  section: SurveySection | undefined,
  settings: Pick<SurveySettings, "progressiveWithinSection">,
): "all" | "progressive" {
  const override = section?.reveal ?? "inherit";
  if (override === "all" || override === "progressive") {
    return override;
  }
  return settings.progressiveWithinSection ? "progressive" : "all";
}

/**
 * Within a section, optionally hide questions after the first unanswered one
 * (progressive reveal). Callers should already pass the branching-visible path;
 * unanswered branch gates are excluded upstream by computeVisibleQuestionIds.
 */
export function applyProgressiveReveal(
  questions: SurveyQuestion[],
  answers: Record<string, AnswerValue>,
  enabled: boolean,
): SurveyQuestion[] {
  if (!enabled || questions.length === 0) {
    return questions;
  }
  const revealed: SurveyQuestion[] = [];
  for (const question of questions) {
    revealed.push(question);
    const value = answers[question.id];
    const unanswered =
      question.type === "file_upload" &&
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Array.isArray((value as { files?: unknown }).files)
        ? (value as { files: unknown[] }).files.length === 0
        : !isAnswered(value);
    // Optional questions stay skippable so Next is not a dead end.
    if (question.required && unanswered) {
      break;
    }
  }
  return revealed;
}
