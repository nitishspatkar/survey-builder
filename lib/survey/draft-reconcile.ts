import type { AnswerValue } from "./branching";

/** Keep answers whose question id still exists after a survey edit. */
export function reconcileDraftAnswers(
  answers: Record<string, AnswerValue>,
  questionIds: string[],
): { answers: Record<string, AnswerValue>; droppedKeys: string[] } {
  const allowed = new Set(questionIds);
  const next: Record<string, AnswerValue> = {};
  const droppedKeys: string[] = [];
  for (const [key, value] of Object.entries(answers)) {
    const questionId = key.endsWith("__other") ? key.slice(0, -"__other".length) : key;
    if (allowed.has(questionId)) {
      next[key] = value;
    } else {
      droppedKeys.push(key);
    }
  }
  return { answers: next, droppedKeys };
}
