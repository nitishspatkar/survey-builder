import {
  resolveNextQuestion,
  type AnswerValue,
  type SurveyDefinition,
} from "./branching";
import {
  type PresentationMode,
  type SurveyQuestion,
  type SurveyRecord,
  toBranchingSurveyDefinition,
} from "./catalog";
import { looksLikeExclusiveNoneOption } from "./exclusive-choice";
import {
  UPLOAD_MAX_BYTES,
  UPLOAD_MAX_FILES_PER_QUESTION,
  isFileUploadAnswer,
} from "./uploads/constants";

export type SurveyAnswers = Record<string, AnswerValue>;

function isAnswered(value: AnswerValue): boolean {
  if (value == null) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "object") {
    return Object.keys(value).length > 0;
  }
  return true;
}

function isValidQuestionAnswer(
  question: SurveyQuestion,
  value: AnswerValue,
): { ok: boolean; message?: string } {
  const unanswered =
    question.type === "file_upload" && isFileUploadAnswer(value)
      ? value.files.length === 0
      : !isAnswered(value);
  if (unanswered) {
    return { ok: !question.required, message: "Required question is unanswered." };
  }

  switch (question.type) {
    case "single_choice": {
      const allowed = question.allowOther
        ? [...question.options, "Other"]
        : question.options;
      if (typeof value !== "string" || !allowed.includes(value)) {
        return { ok: false, message: "Invalid single choice answer." };
      }
      return { ok: true };
    }
    case "multiple_choice": {
      const allowed = question.allowOther
        ? [...question.options, "Other"]
        : question.options;
      if (
        !Array.isArray(value) ||
        !value.every((v) => typeof v === "string" && allowed.includes(v))
      ) {
        return { ok: false, message: "Invalid multiple choice answer." };
      }
      const hasExclusive = value.some((item) => looksLikeExclusiveNoneOption(item));
      const hasInterest = value.some((item) => !looksLikeExclusiveNoneOption(item));
      if (hasExclusive && hasInterest) {
        return {
          ok: false,
          message: "“None of the above” cannot be combined with other options.",
        };
      }
      if (question.minSelections && value.length < question.minSelections) {
        return { ok: false, message: "Too few selected options." };
      }
      if (question.maxSelections && value.length > question.maxSelections) {
        return { ok: false, message: "Too many selected options." };
      }
      return { ok: true };
    }
    case "numeric": {
      const numeric =
        typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
      if (!Number.isFinite(numeric)) {
        return { ok: false, message: "Numeric answer is invalid." };
      }
      if (question.min !== undefined && numeric < question.min) {
        return { ok: false, message: `Value must be at least ${question.min}.` };
      }
      if (question.max !== undefined && numeric > question.max) {
        return { ok: false, message: `Value must be at most ${question.max}.` };
      }
      return { ok: true };
    }
    case "short_text":
    case "long_text":
      if (typeof value !== "string") {
        return { ok: false, message: "Text answer is invalid." };
      }
      if (question.minLength && value.length < question.minLength) {
        return { ok: false, message: `Answer must be at least ${question.minLength} characters.` };
      }
      if (question.maxLength && value.length > question.maxLength) {
        return { ok: false, message: `Answer must be at most ${question.maxLength} characters.` };
      }
      if (
        question.type === "short_text" &&
        question.textFormat === "email" &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
      ) {
        return { ok: false, message: "Enter a valid email address." };
      }
      return { ok: true };
    case "likert": {
      const numeric =
        typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
      if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) {
        return { ok: false, message: "Likert answer must be an integer." };
      }
      if (numeric < question.scaleMin || numeric > question.scaleMax) {
        return {
          ok: false,
          message: `Likert value must be between ${question.scaleMin} and ${question.scaleMax}.`,
        };
      }
      return { ok: true };
    }
    case "file_upload": {
      if (!isFileUploadAnswer(value)) {
        return { ok: false, message: "Invalid file upload answer." };
      }
      const maxFiles = Math.min(
        Math.max(question.maxFiles || UPLOAD_MAX_FILES_PER_QUESTION, 1),
        UPLOAD_MAX_FILES_PER_QUESTION,
      );
      if (value.files.length > maxFiles) {
        return { ok: false, message: `You can upload at most ${maxFiles} files.` };
      }
      for (const file of value.files) {
        if (file.sizeBytes <= 0 || file.sizeBytes > UPLOAD_MAX_BYTES) {
          return { ok: false, message: "One of the uploaded files has an invalid size." };
        }
      }
      return { ok: true };
    }
    case "ranking": {
      if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
        return { ok: false, message: "Ranking answer must be an ordered list." };
      }
      if (value.length !== question.options.length) {
        return { ok: false, message: "Ranking must include every option exactly once." };
      }
      const unique = new Set(value);
      if (unique.size !== value.length) {
        return { ok: false, message: "Ranking options must be unique." };
      }
      if (!question.options.every((option) => unique.has(option))) {
        return { ok: false, message: "Ranking contains unknown options." };
      }
      return { ok: true };
    }
    case "matrix": {
      if (typeof value !== "object" || value == null || Array.isArray(value)) {
        return { ok: false, message: "Matrix answer must be an object." };
      }
      const matrix = value as Record<string, string | number | string[]>;
      const selectionMode = question.selectionMode ?? "single";
      for (const row of question.rows) {
        const cell = matrix[row];
        if (cell == null || (typeof cell === "string" && cell.trim() === "")) {
          if (question.required) {
            return { ok: false, message: `Missing matrix answer for row "${row}".` };
          }
          continue;
        }
        if (selectionMode === "multiple") {
          if (
            !Array.isArray(cell) ||
            !cell.every((item) => typeof item === "string" && question.columns.includes(item))
          ) {
            return { ok: false, message: `Invalid matrix selections for row "${row}".` };
          }
        } else if (typeof cell !== "string" || !question.columns.includes(cell)) {
          return { ok: false, message: `Invalid matrix selection for row "${row}".` };
        }
      }
      return { ok: true };
    }
    default:
      return { ok: false, message: "Unsupported question type." };
  }
}

function branchingDependsOnAnswers(
  survey: SurveyRecord,
  questionId: string,
): boolean {
  const entry = survey.branching.find((item) => item.questionId === questionId);
  if (!entry) {
    return false;
  }
  // Only stop for rules that inspect answers. Unconditional ("always") rules
  // can resolve without waiting.
  return entry.rules.some((rule) => rule.when.conditions.length > 0);
}

/**
 * Questions on the live path given current answers.
 * Stops at an unanswered question that has answer-dependent branching so
 * later/conditional questions are not shown (or answerable) early.
 */
export function computeVisibleQuestionIds(
  survey: SurveyRecord,
  answers: SurveyAnswers,
): string[] {
  const definition: SurveyDefinition = toBranchingSurveyDefinition(survey);
  const ids: string[] = [];
  const seen = new Set<string>();
  let currentId: string | null = survey.questions[0]?.id ?? null;
  let steps = 0;
  const maxSteps = survey.questions.length + survey.branching.length + 5;

  while (currentId && !seen.has(currentId) && steps < maxSteps) {
    ids.push(currentId);
    seen.add(currentId);
    steps += 1;

    if (
      branchingDependsOnAnswers(survey, currentId) &&
      !isAnswered(answers[currentId])
    ) {
      break;
    }

    const next = resolveNextQuestion(definition, currentId, answers);
    currentId = next.nextQuestionId;
  }

  return ids;
}

/**
 * True when current answers send the participant to the end before the last
 * survey question. Completing the final question is a normal finish.
 */
export function surveyEndedByBranching(
  survey: SurveyRecord,
  answers: SurveyAnswers,
): boolean {
  const visibleIds = computeVisibleQuestionIds(survey, answers);
  const lastVisibleId = visibleIds[visibleIds.length - 1];
  const lastQuestionId = survey.questions[survey.questions.length - 1]?.id;
  if (!lastVisibleId || !lastQuestionId || lastVisibleId === lastQuestionId) {
    return false;
  }
  const next = resolveNextQuestion(
    toBranchingSurveyDefinition(survey),
    lastVisibleId,
    answers,
  );
  return next.endSurvey || !next.nextQuestionId;
}

function otherTextKey(questionId: string): string {
  return `${questionId}__other`;
}

export function validateSurveyAnswers(
  survey: SurveyRecord,
  answers: SurveyAnswers,
  _mode: PresentationMode,
  options?: { onlyQuestionIds?: Iterable<string> },
): { ok: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  // Always validate the branched path only — never require answers for skipped arms.
  const visibleIds = new Set(computeVisibleQuestionIds(survey, answers));
  const onlyIds =
    options?.onlyQuestionIds != null ? new Set(options.onlyQuestionIds) : null;

  for (const question of survey.questions) {
    if (!visibleIds.has(question.id)) {
      continue;
    }
    if (onlyIds && !onlyIds.has(question.id)) {
      continue;
    }
    const verdict = isValidQuestionAnswer(question, answers[question.id]);
    if (!verdict.ok) {
      errors[question.id] = verdict.message ?? "Invalid answer.";
      continue;
    }

    if (question.type === "single_choice" || question.type === "multiple_choice") {
      const offersOther =
        Boolean(question.allowOther) || question.options.includes("Other");
      if (offersOther) {
        const value = answers[question.id];
        const selectedOther =
          question.type === "single_choice"
            ? value === "Other"
            : Array.isArray(value) && value.includes("Other");
        if (selectedOther) {
          const other = answers[otherTextKey(question.id)];
          if (typeof other !== "string" || other.trim().length === 0) {
            errors[question.id] = 'Please specify your answer for “Other”.';
          }
        }
      }
    }
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

