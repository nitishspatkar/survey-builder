import { validateBranching, type QuestionBranching } from "./branching";
import {
  type PresentationMode,
  type SurveyLayoutItem,
  type SurveyQuestion,
  type SurveyRecord,
  type SurveySection,
  type SurveyStatus,
  toBranchingSurveyDefinition,
} from "./catalog";
import {
  applyLayoutToQuestions,
  reconcileSurveyStructure,
} from "./layout";
import { normalizeSurveySettings, type SurveySettings } from "./settings";

export type SurveyDraftInput = {
  id: string;
  title: string;
  description: string;
  status: SurveyStatus;
  supportedModes: PresentationMode[];
  questions: SurveyQuestion[];
  branching: QuestionBranching[];
  sections?: SurveySection[];
  layout?: SurveyLayoutItem[];
  settings?: Partial<SurveySettings>;
  /** Requested participant link name; resolved/validated by the save route. */
  publicSlug?: string;
};

export type SurveyDraftIssue = {
  severity: "error" | "warning";
  message: string;
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateQuestionShape(question: SurveyQuestion): string | null {
  if (!isNonEmptyString(question.id)) {
    return "Question id is required.";
  }
  if (!isNonEmptyString(question.prompt)) {
    return `Question ${question.id} is missing a prompt.`;
  }

  switch (question.type) {
    case "single_choice":
    case "multiple_choice":
    case "ranking":
      if (!Array.isArray(question.options) || question.options.length === 0) {
        return `Question ${question.id} needs at least one option.`;
      }
      return null;
    case "likert":
      if (
        typeof question.scaleMin !== "number" ||
        typeof question.scaleMax !== "number" ||
        question.scaleMax <= question.scaleMin
      ) {
        return `Question ${question.id} has an invalid Likert scale.`;
      }
      return null;
    case "matrix":
      if (!Array.isArray(question.rows) || question.rows.length === 0) {
        return `Question ${question.id} needs matrix rows.`;
      }
      if (!Array.isArray(question.columns) || question.columns.length === 0) {
        return `Question ${question.id} needs matrix columns.`;
      }
      return null;
    case "numeric":
    case "short_text":
    case "long_text":
      return null;
    case "file_upload":
      if (
        typeof question.maxFiles !== "number" ||
        !Number.isInteger(question.maxFiles) ||
        question.maxFiles < 1 ||
        question.maxFiles > 3
      ) {
        return `Question ${question.id} must allow between 1 and 3 files.`;
      }
      return null;
    default:
      return `Question ${(question as SurveyQuestion).id} has an unsupported type.`;
  }
}

export function mergeSurveyDraftWithExisting(
  draft: SurveyDraftInput,
  existing: SurveyRecord,
): SurveyDraftInput {
  const previousById = new Map(existing.questions.map((question) => [question.id, question]));
  return {
    ...draft,
    settings: {
      ...(existing.settings ?? {}),
      ...(draft.settings ?? {}),
    },
    questions: (draft.questions ?? []).map((question) => {
      if (typeof question.required === "boolean") {
        return question;
      }
      const previous = previousById.get(question.id);
      return {
        ...question,
        required: previous?.required ?? false,
      };
    }),
  };
}

export function validateSurveyDraft(draft: SurveyDraftInput): {
  ok: boolean;
  issues: SurveyDraftIssue[];
  survey?: SurveyRecord;
} {
  const issues: SurveyDraftIssue[] = [];

  if (!isNonEmptyString(draft.id)) {
    issues.push({ severity: "error", message: "Survey id is required." });
  }
  if (!isNonEmptyString(draft.title)) {
    issues.push({ severity: "error", message: "Survey title is required." });
  }
  if (!Array.isArray(draft.supportedModes) || draft.supportedModes.length === 0) {
    issues.push({
      severity: "error",
      message: "At least one presentation mode is required.",
    });
  }
  if (!["draft", "pilot", "open", "closed"].includes(draft.status)) {
    issues.push({ severity: "error", message: "Invalid survey status." });
  }
  if (!Array.isArray(draft.questions) || draft.questions.length === 0) {
    issues.push({ severity: "error", message: "Add at least one question." });
  }

  const ids = new Set<string>();
  for (const question of draft.questions ?? []) {
    if (ids.has(question.id)) {
      issues.push({
        severity: "error",
        message: `Duplicate question id: ${question.id}`,
      });
    }
    ids.add(question.id);
    const shapeError = validateQuestionShape(question);
    if (shapeError) {
      issues.push({ severity: "error", message: shapeError });
    }
  }

  const provisional: SurveyRecord = {
    id: draft.id,
    title: draft.title,
    description: draft.description ?? "",
    status: draft.status,
    supportedModes: ["section"],
    questions: draft.questions,
    branching: draft.branching ?? [],
    sections: draft.sections ?? [],
    layout: draft.layout,
    settings: normalizeSurveySettings(draft.settings, draft.supportedModes),
  };
  const reconciled = reconcileSurveyStructure(provisional);
  const survey: SurveyRecord = {
    ...provisional,
    layout: reconciled.layout,
    questions: reconciled.questions,
    sections: reconciled.sections,
  };

  const branchingIssues = validateBranching(toBranchingSurveyDefinition(survey));
  for (const issue of branchingIssues) {
    issues.push({ severity: issue.severity, message: issue.message });
  }

  const hasErrors = issues.some((issue) => issue.severity === "error");
  return {
    ok: !hasErrors,
    issues,
    survey: hasErrors ? undefined : survey,
  };
}

export function createEmptyQuestion(
  type: SurveyQuestion["type"],
  id: string,
): SurveyQuestion {
  switch (type) {
    case "single_choice":
      return {
        id,
        type,
        prompt: "New single choice question",
        required: true,
        options: ["Option A", "Option B"],
      };
    case "multiple_choice":
      return {
        id,
        type,
        prompt: "New multiple choice question",
        required: false,
        options: ["Option A", "Option B"],
      };
    case "numeric":
      return {
        id,
        type,
        prompt: "New numeric question",
        required: true,
        min: 0,
        max: 100,
      };
    case "short_text":
      return {
        id,
        type,
        prompt: "New short text question",
        required: false,
        maxLength: 200,
      };
    case "long_text":
      return {
        id,
        type,
        prompt: "New long text question",
        required: false,
        maxLength: 1200,
      };
    case "likert":
      return {
        id,
        type,
        prompt: "New Likert question",
        required: true,
        scaleMin: 1,
        scaleMax: 5,
        minLabel: "Low",
        maxLabel: "High",
      };
    case "ranking":
      return {
        id,
        type,
        prompt: "New ranking question",
        required: false,
        options: ["Item A", "Item B", "Item C"],
      };
    case "matrix":
      return {
        id,
        type,
        prompt: "New matrix question",
        required: false,
        rows: ["Row 1", "Row 2"],
        columns: ["Low", "Medium", "High"],
        selectionMode: "single",
      };
    case "file_upload":
      return {
        id,
        type,
        prompt: "Upload a screenshot or PDF (up to 3 files, 5 MB each)",
        required: false,
        maxFiles: 3,
      };
  }
}

export function createToggleQuestion(id: string): SurveyQuestion {
  return {
    id,
    type: "single_choice",
    prompt: "Would you be willing to continue?",
    required: true,
    options: ["No", "Yes"],
    display: "toggle",
  };
}

function hasOptions(
  question: SurveyQuestion,
): question is SurveyQuestion & { options: string[] } {
  return (
    question.type === "single_choice" ||
    question.type === "multiple_choice" ||
    question.type === "ranking"
  );
}

/**
 * Change a question's type while keeping prompt/description/required/section
 * and carrying over compatible fields (e.g. options between choice types).
 */
export function convertQuestionType(
  question: SurveyQuestion,
  nextType: SurveyQuestion["type"],
): SurveyQuestion {
  if (question.type === nextType) {
    return question;
  }

  const base = createEmptyQuestion(nextType, question.id);
  const preserved = {
    ...base,
    prompt: question.prompt,
    description: question.description,
    required: question.required,
    sectionId: question.sectionId,
  };

  if (hasOptions(question) && hasOptions(preserved)) {
    const options = question.options.map((option) => option.trim()).filter(Boolean);
    if (options.length > 0) {
      preserved.options = options;
    }
  }

  if (
    (question.type === "single_choice" || question.type === "multiple_choice") &&
    (preserved.type === "single_choice" || preserved.type === "multiple_choice") &&
    question.allowOther
  ) {
    preserved.allowOther = true;
  }

  if (
    (question.type === "short_text" || question.type === "long_text") &&
    (preserved.type === "short_text" || preserved.type === "long_text")
  ) {
    if (question.minLength != null) preserved.minLength = question.minLength;
    if (question.maxLength != null) preserved.maxLength = question.maxLength;
    if (question.type === "short_text" && preserved.type === "short_text") {
      preserved.textFormat = question.textFormat;
    }
  }

  if (question.type === "likert" && preserved.type === "numeric") {
    preserved.min = question.scaleMin;
    preserved.max = question.scaleMax;
  }

  if (question.type === "numeric" && preserved.type === "likert") {
    preserved.scaleMin = question.min ?? 1;
    preserved.scaleMax = question.max ?? 5;
  }

  return preserved;
}

function remapBranchDestination(
  destination: QuestionBranching["defaultDestination"],
  idMap: Map<string, string>,
): QuestionBranching["defaultDestination"] | undefined {
  if (!destination) {
    return undefined;
  }
  if (destination.kind !== "question") {
    return destination;
  }
  const nextId = idMap.get(destination.questionId);
  if (!nextId) {
    return undefined;
  }
  return { kind: "question", questionId: nextId };
}

function remapBranchingEntries(
  branching: QuestionBranching[],
  idMap: Map<string, string>,
): QuestionBranching[] {
  const remapped: QuestionBranching[] = [];

  for (const entry of branching) {
    const questionId = idMap.get(entry.questionId);
    if (!questionId) {
      continue;
    }

    const rules = entry.rules.flatMap((rule, ruleIndex) => {
      const conditions = rule.when.conditions.flatMap((condition) => {
        const mapped = idMap.get(condition.questionId);
        if (!mapped) {
          return [];
        }
        return [{ ...condition, questionId: mapped }];
      });
      if (conditions.length === 0) {
        return [];
      }
      const destination = remapBranchDestination(rule.destination, idMap);
      if (rule.destination.kind === "question" && !destination) {
        return [];
      }
      return [
        {
          ...rule,
          id: `${questionId}-rule-${ruleIndex + 1}`,
          when: { ...rule.when, conditions },
          destination: destination ?? rule.destination,
        },
      ];
    });

    const defaultDestination = remapBranchDestination(entry.defaultDestination, idMap);
    if (
      entry.defaultDestination?.kind === "question" &&
      entry.defaultDestination &&
      !defaultDestination
    ) {
      remapped.push({ questionId, rules });
      continue;
    }

    remapped.push({
      questionId,
      rules,
      ...(defaultDestination ? { defaultDestination } : {}),
    });
  }

  return remapped;
}

/**
 * Assign sequential q1..qn ids in layout order and rewrite branching to match.
 * Used while a survey is still editable (draft/pilot); freeze once published.
 */
export function renumberQuestionsSequentially(
  questions: SurveyQuestion[],
  layout: SurveyLayoutItem[],
  branching: QuestionBranching[],
): {
  questions: SurveyQuestion[];
  layout: SurveyLayoutItem[];
  branching: QuestionBranching[];
  idMap: Map<string, string>;
} {
  const ordered = applyLayoutToQuestions(questions, layout);
  const idMap = new Map<string, string>();
  for (let index = 0; index < ordered.length; index += 1) {
    idMap.set(ordered[index].id, `q${index + 1}`);
  }

  const alreadySequential = ordered.every(
    (question, index) => question.id === `q${index + 1}`,
  );
  if (alreadySequential) {
    return {
      questions: ordered,
      layout,
      branching,
      idMap,
    };
  }

  const nextQuestions = ordered.map((question, index) => ({
    ...question,
    id: `q${index + 1}`,
  }));
  const nextLayout = layout.map((item) =>
    item.type === "question"
      ? { ...item, id: idMap.get(item.id) ?? item.id }
      : item,
  );

  return {
    questions: nextQuestions,
    layout: nextLayout,
    branching: remapBranchingEntries(branching, idMap),
    idMap,
  };
}
