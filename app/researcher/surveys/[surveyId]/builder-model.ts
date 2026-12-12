import type {
  BranchCondition,
  BranchDestination,
  BranchOperator,
  BranchRule,
  QuestionBranching,
  QuestionType,
} from "@/lib/survey/branching";
import type {
  SurveyLayoutItem,
  SurveyQuestion,
  SurveyRecord,
  SurveySection,
  SurveyStatus,
} from "@/lib/survey/catalog";
import { reconcileSurveyStructure } from "@/lib/survey/layout";
import { renumberQuestionsSequentially } from "@/lib/survey/survey-draft";

export function canRenumberQuestionIds(status: SurveyStatus): boolean {
  return status === "draft" || status === "pilot";
}

export function structureForEditor(survey: SurveyRecord): {
  questions: SurveyQuestion[];
  layout: SurveyLayoutItem[];
  sections: SurveySection[];
  branching: QuestionBranching[];
} {
  const reconciled = reconcileSurveyStructure(survey);
  if (!canRenumberQuestionIds(survey.status)) {
    return {
      questions: reconciled.questions,
      layout: reconciled.layout,
      sections: reconciled.sections,
      branching: survey.branching,
    };
  }
  const renumbered = renumberQuestionsSequentially(
    reconciled.questions,
    reconciled.layout,
    survey.branching,
  );
  return {
    questions: renumbered.questions,
    layout: renumbered.layout,
    sections: reconciled.sections,
    branching: renumbered.branching,
  };
}

export type SaveIssue = { severity: "error" | "warning"; message: string };
export type EditorTab = "edit" | "map" | "set" | "pub";
export type TraceAnswers = Record<string, string>;

export const QUESTION_TYPES: Array<{ value: QuestionType; label: string }> = [
  { value: "single_choice", label: "Single choice" },
  { value: "multiple_choice", label: "Multiple choice" },
  { value: "likert", label: "Likert" },
  { value: "numeric", label: "Numeric" },
  { value: "short_text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "ranking", label: "Ranking" },
  { value: "matrix", label: "Matrix" },
  { value: "file_upload", label: "File upload" },
];

export const OPERATOR_LABELS: Record<BranchOperator, string> = {
  equals: "equals",
  not_equals: "does not equal",
  contains_option: "includes",
  not_contains_option: "does not include",
  greater_than: "is greater than",
  greater_or_equal: "is at least",
  less_than: "is less than",
  less_or_equal: "is at most",
  is_answered: "is answered",
  is_not_answered: "is not answered",
};

export const EDGE_HUES = [250, 30, 150, 310, 80, 200, 0, 180];

export function typeLabel(type: QuestionType): string {
  return QUESTION_TYPES.find((item) => item.value === type)?.label ?? type;
}

/** Keep raw lines while typing so Enter / spaces work in option editors. */
export function linesToList(value: string): string[] {
  return value.split("\n");
}

export function listToLines(values: string[] | undefined): string {
  return (values ?? []).join("\n");
}

/** Drop blank / whitespace-only lines once the field blurs. */
export function normalizeLines(values: string[] | undefined): string[] {
  return (values ?? []).map((line) => line.trim()).filter(Boolean);
}

export function shortText(value: string, max = 52): string {
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`;
}

export function operatorsFor(question: SurveyQuestion | undefined): BranchOperator[] {
  if (!question) {
    return ["equals", "not_equals", "is_answered", "is_not_answered"];
  }
  switch (question.type) {
    case "single_choice":
    case "ranking":
      return ["equals", "not_equals", "is_answered", "is_not_answered"];
    case "multiple_choice":
      return [
        "contains_option",
        "not_contains_option",
        "is_answered",
        "is_not_answered",
      ];
    case "likert":
    case "numeric":
      return [
        "equals",
        "not_equals",
        "greater_than",
        "greater_or_equal",
        "less_than",
        "less_or_equal",
        "is_answered",
        "is_not_answered",
      ];
    case "file_upload":
      return ["is_answered", "is_not_answered"];
    default:
      return ["equals", "not_equals", "is_answered", "is_not_answered"];
  }
}

export function valueOptionsFor(question: SurveyQuestion | undefined): string[] {
  if (!question) {
    return [];
  }
  if (
    question.type === "single_choice" ||
    question.type === "multiple_choice" ||
    question.type === "ranking"
  ) {
    return question.options;
  }
  if (question.type === "likert") {
    const values: string[] = [];
    for (let value = question.scaleMin; value <= question.scaleMax; value += 1) {
      values.push(String(value));
    }
    return values;
  }
  return [];
}

export function needsValue(operator: BranchOperator): boolean {
  return operator !== "is_answered" && operator !== "is_not_answered";
}

export function usedEqualsValues(rules: BranchRule[], questionId: string): Set<string> {
  const used = new Set<string>();
  for (const rule of rules) {
    for (const condition of rule.when.conditions) {
      if (
        condition.questionId === questionId &&
        condition.operator === "equals" &&
        condition.value != null &&
        String(condition.value).trim() !== ""
      ) {
        used.add(String(condition.value).trim());
      }
    }
  }
  return used;
}

export function defaultCondition(
  questions: SurveyQuestion[],
  sourceQuestionId: string,
  existingRules: BranchRule[] = [],
): BranchCondition {
  const sourceIndex = questions.findIndex((question) => question.id === sourceQuestionId);
  const prior = questions.slice(0, Math.max(0, sourceIndex + 1));
  const target = prior[prior.length - 1] ?? questions[0];
  const operator = operatorsFor(target)[0] ?? "equals";
  const options = valueOptionsFor(target);
  const used = usedEqualsValues(existingRules, target?.id ?? sourceQuestionId);
  const nextOption =
    options.find((option) => !used.has(option.trim())) ?? options[0] ?? "";
  return {
    questionId: target?.id ?? sourceQuestionId,
    operator,
    value: needsValue(operator) ? nextOption : undefined,
  };
}

export function emptyRule(
  questions: SurveyQuestion[],
  sourceQuestionId: string,
  existingRules: BranchRule[] = [],
  unconditional = false,
): BranchRule {
  return {
    id: `rule-${sourceQuestionId}-${Date.now()}`,
    when: {
      combinator: "all",
      conditions: unconditional
        ? []
        : [defaultCondition(questions, sourceQuestionId, existingRules)],
    },
    destination: { kind: "next" },
  };
}

export function destinationSelectValue(destination: BranchDestination | undefined): string {
  if (!destination) {
    return "linear";
  }
  if (destination.kind === "end") {
    return "end";
  }
  if (destination.kind === "next") {
    return "next";
  }
  if (destination.kind === "section") {
    return `section:${destination.sectionId}`;
  }
  return destination.questionId;
}

export function parseOptionalDestination(value: string): BranchDestination | undefined {
  if (value === "linear") {
    return undefined;
  }
  return parseDestination(value);
}

export function destinationPhrase(
  rule: BranchRule,
  sections: SurveySection[] = [],
): string {
  const destination = rule.destination;
  if (destination.kind === "end") {
    return "end the survey";
  }
  if (destination.kind === "next") {
    return "go to the next question";
  }
  if (destination.kind === "section") {
    const title =
      sections.find((section) => section.id === destination.sectionId)?.title ||
      destination.sectionId;
    return `go to section “${title}”`;
  }
  return `go to ${destination.questionId}`;
}

export function ruleSentence(rule: BranchRule, sections: SurveySection[] = []): string {
  const dest = destinationPhrase(rule, sections);
  if (rule.when.conditions.length === 0) {
    return `Always ${dest}.`;
  }
  const join = rule.when.combinator === "any" ? " or " : " and ";
  const parts = rule.when.conditions.map((condition) => {
    const label = OPERATOR_LABELS[condition.operator] ?? condition.operator;
    if (!needsValue(condition.operator)) {
      return `${condition.questionId} ${label}`;
    }
    return `${condition.questionId} ${label} “${condition.value ?? ""}”`;
  });
  return `If ${parts.join(join)}, ${dest}.`;
}

export function destinationKey(rule: BranchRule): string {
  if (rule.destination.kind === "end") {
    return "end";
  }
  if (rule.destination.kind === "next") {
    return "next";
  }
  if (rule.destination.kind === "section") {
    return `section:${rule.destination.sectionId}`;
  }
  return rule.destination.questionId;
}

export function parseDestination(value: string): BranchRule["destination"] {
  if (value === "end") {
    return { kind: "end" };
  }
  if (value === "next") {
    return { kind: "next" };
  }
  if (value.startsWith("section:")) {
    return { kind: "section", sectionId: value.slice("section:".length) };
  }
  return { kind: "question", questionId: value };
}

export function cloneQuestion(question: SurveyQuestion, id: string): SurveyQuestion {
  return { ...structuredClone(question), id };
}

export function mapQuestionLabel(index: number): string {
  return `Q${index + 1}`;
}

export function destinationChipLabel(
  destination: BranchDestination,
  sections: SurveySection[],
  questionIndexById: Map<string, number>,
): string {
  if (destination.kind === "end") return "End";
  if (destination.kind === "next") return "next";
  if (destination.kind === "section") {
    const title =
      sections.find((section) => section.id === destination.sectionId)?.title ||
      destination.sectionId;
    return `§ ${shortText(title, 28)}`;
  }
  const index = questionIndexById.get(destination.questionId);
  return index != null ? mapQuestionLabel(index) : shortText(destination.questionId, 18);
}

export function ruleChipLabel(
  rule: BranchRule,
  sections: SurveySection[] = [],
  questionIndexById: Map<string, number> = new Map(),
  sourceQuestionId?: string,
): string {
  const dest = destinationChipLabel(rule.destination, sections, questionIndexById);
  if (rule.when.conditions.length === 0) {
    return `always → ${dest}`;
  }

  // Prefer compact “No” → End chips for simple same-question equals/contains rules.
  if (rule.when.conditions.length === 1) {
    const condition = rule.when.conditions[0]!;
    const sameSource =
      !sourceQuestionId || condition.questionId === sourceQuestionId;
    if (
      sameSource &&
      needsValue(condition.operator) &&
      (condition.operator === "equals" ||
        condition.operator === "contains_option") &&
      condition.value
    ) {
      return `“${shortText(String(condition.value), 24)}” → ${dest}`;
    }
  }

  const join = rule.when.combinator === "any" ? " or " : " and ";
  const parts = rule.when.conditions.map((condition) => {
    const label = OPERATOR_LABELS[condition.operator] ?? condition.operator;
    const qIndex = questionIndexById.get(condition.questionId);
    const qLabel =
      qIndex != null ? mapQuestionLabel(qIndex) : shortText(condition.questionId, 14);
    if (!needsValue(condition.operator)) {
      return `${qLabel} ${label}`;
    }
    return `${qLabel} ${label} “${shortText(String(condition.value ?? ""), 20)}”`;
  });
  return `${parts.join(join)} → ${dest}`;
}
