import type { FileUploadAnswer } from "./uploads/constants";

export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "likert"
  | "short_text"
  | "long_text"
  | "numeric"
  | "ranking"
  | "matrix"
  | "file_upload";

export type AnswerValue =
  | string
  | number
  | string[]
  | FileUploadAnswer
  | Record<string, string | number | string[]>
  | null
  | undefined;

export type BranchOperator =
  | "equals"
  | "not_equals"
  | "contains_option"
  | "not_contains_option"
  | "greater_than"
  | "greater_or_equal"
  | "less_than"
  | "less_or_equal"
  | "is_answered"
  | "is_not_answered";

export type BranchCondition = {
  questionId: string;
  operator: BranchOperator;
  value?: string | number;
};

export type BranchConditionGroup = {
  combinator: "all" | "any";
  conditions: BranchCondition[];
};

export type BranchDestination =
  | { kind: "question"; questionId: string }
  | { kind: "section"; sectionId: string }
  | { kind: "next" }
  | { kind: "end" };

export type BranchRule = {
  id: string;
  when: BranchConditionGroup;
  destination: BranchDestination;
};

export type QuestionBranching = {
  questionId: string;
  rules: BranchRule[];
  defaultDestination?: BranchDestination;
};

export type SurveyQuestion = {
  id: string;
  type: QuestionType;
  required: boolean;
  sectionId?: string;
};

export type SurveyDefinition = {
  questions: SurveyQuestion[];
  branching: QuestionBranching[];
  sections?: Array<{ id: string; title?: string }>;
};

export type BranchingIssue = {
  code:
    | "UNKNOWN_SOURCE_QUESTION"
    | "UNKNOWN_CONDITION_QUESTION"
    | "UNKNOWN_DESTINATION_QUESTION"
    | "UNKNOWN_DESTINATION_SECTION"
    | "EMPTY_SECTION_DESTINATION"
    | "NON_PRIOR_CONDITION_REFERENCE"
    | "ALWAYS_RULE_SHADOWS"
    | "MISSING_RULES"
    | "UNREACHABLE_QUESTION"
    | "POTENTIAL_LOOP";
  severity: "error" | "warning";
  message: string;
  questionId?: string;
  ruleId?: string;
};

export type ResolveNextQuestionResult = {
  nextQuestionId: string | null;
  endSurvey: boolean;
  matchedRuleId?: string;
};

type AnswersByQuestionId = Record<string, AnswerValue>;

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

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
    if ("files" in value && Array.isArray(value.files)) {
      return value.files.length > 0;
    }
    return Object.keys(value).length > 0;
  }
  return true;
}

function asComparableString(value: unknown): string | null {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

export function evaluateCondition(
  answer: AnswerValue,
  condition: BranchCondition,
): boolean {
  switch (condition.operator) {
    case "is_answered":
      return isAnswered(answer);
    case "is_not_answered":
      return !isAnswered(answer);
    case "equals": {
      const left = asComparableString(answer);
      const right = asComparableString(condition.value);
      return left !== null && right !== null && left === right;
    }
    case "not_equals": {
      const right = asComparableString(condition.value);
      if (right === null) {
        return false;
      }
      const left = asComparableString(answer);
      // Unanswered is treated as not equal to a concrete value.
      if (left === null) {
        return true;
      }
      return left !== right;
    }
    case "contains_option":
      return Array.isArray(answer) && answer.includes(String(condition.value ?? ""));
    case "not_contains_option":
      return !Array.isArray(answer) || !answer.includes(String(condition.value ?? ""));
    case "greater_than": {
      const left = toNumber(answer);
      const right = toNumber(condition.value);
      return left !== null && right !== null && left > right;
    }
    case "greater_or_equal": {
      const left = toNumber(answer);
      const right = toNumber(condition.value);
      return left !== null && right !== null && left >= right;
    }
    case "less_than": {
      const left = toNumber(answer);
      const right = toNumber(condition.value);
      return left !== null && right !== null && left < right;
    }
    case "less_or_equal": {
      const left = toNumber(answer);
      const right = toNumber(condition.value);
      return left !== null && right !== null && left <= right;
    }
    default:
      return false;
  }
}

function evaluateGroup(
  answers: AnswersByQuestionId,
  group: BranchConditionGroup,
): boolean {
  // Empty condition list = unconditional ("always") rule.
  if (group.conditions.length === 0) {
    return true;
  }

  if (group.combinator === "all") {
    return group.conditions.every((c) => evaluateCondition(answers[c.questionId], c));
  }
  return group.conditions.some((c) => evaluateCondition(answers[c.questionId], c));
}

function getQuestionIndexMap(survey: SurveyDefinition): Map<string, number> {
  const map = new Map<string, number>();
  survey.questions.forEach((q, idx) => map.set(q.id, idx));
  return map;
}

function getBranchingMap(survey: SurveyDefinition): Map<string, QuestionBranching> {
  const map = new Map<string, QuestionBranching>();
  for (const b of survey.branching) {
    map.set(b.questionId, b);
  }
  return map;
}

export function firstQuestionIdInSection(
  survey: SurveyDefinition,
  sectionId: string,
): string | null {
  const match = survey.questions.find(
    (question) => question.sectionId === sectionId,
  );
  return match?.id ?? null;
}

/**
 * Questions belonging to a branch arm. Section destinations (and jumps to the
 * first question of a section) include every question in that section so
 * exclusive multi-question sections are skipped as a whole.
 */
function destinationArmQuestionIds(
  survey: SurveyDefinition,
  destination: BranchDestination,
): string[] {
  if (destination.kind === "section") {
    return survey.questions
      .filter((question) => question.sectionId === destination.sectionId)
      .map((question) => question.id);
  }
  if (destination.kind === "question") {
    const start = survey.questions.find(
      (question) => question.id === destination.questionId,
    );
    if (!start) {
      return [];
    }
    if (
      start.sectionId &&
      firstQuestionIdInSection(survey, start.sectionId) === start.id
    ) {
      return survey.questions
        .filter((question) => question.sectionId === start.sectionId)
        .map((question) => question.id);
    }
    return [start.id];
  }
  return [];
}

/**
 * Skip sibling follow-ups from the same choice once one arm was taken
 * (e.g. skip Apple follow-up after choosing Mango, or skip the whole History
 * section after choosing Math). Shared converge questions that are only
 * reached linearly are not skipped.
 */
function isUnmatchedBranchArm(
  survey: SurveyDefinition,
  questionId: string,
  answers: AnswersByQuestionId,
): boolean {
  for (const branching of survey.branching) {
    if (branching.questionId === questionId) {
      continue;
    }
    if (!isAnswered(answers[branching.questionId])) {
      continue;
    }

    const arms: Array<{ entry: string; ids: Set<string> }> = [];
    let matchedEntry: string | null = null;
    for (const rule of branching.rules) {
      if (rule.when.conditions.length === 0) {
        continue;
      }
      const armIds = destinationArmQuestionIds(survey, rule.destination);
      if (armIds.length === 0) {
        continue;
      }
      const entry = armIds[0]!;
      arms.push({ entry, ids: new Set(armIds) });
      if (!matchedEntry && evaluateGroup(answers, rule.when)) {
        matchedEntry = entry;
      }
    }

    // Need at least two exclusive arms; a single jump target may be a converge point.
    const uniqueEntries = new Set(arms.map((arm) => arm.entry));
    if (uniqueEntries.size < 2 || !matchedEntry) {
      continue;
    }

    for (const arm of arms) {
      if (arm.entry === matchedEntry) {
        continue;
      }
      if (arm.ids.has(questionId)) {
        return true;
      }
    }
  }
  return false;
}

function nextLinearQuestionId(
  survey: SurveyDefinition,
  fromIndex: number,
  answers: AnswersByQuestionId,
): string | null {
  for (let index = fromIndex + 1; index < survey.questions.length; index += 1) {
    const candidate = survey.questions[index];
    if (!isUnmatchedBranchArm(survey, candidate.id, answers)) {
      return candidate.id;
    }
  }
  return null;
}

function resolveDestination(
  survey: SurveyDefinition,
  currentQuestionId: string,
  destination: BranchDestination | undefined,
  answers: AnswersByQuestionId,
): string | null {
  if (!destination || destination.kind === "end") {
    return null;
  }
  if (destination.kind === "next") {
    const currentIndex = getQuestionIndexMap(survey).get(currentQuestionId);
    if (currentIndex === undefined) {
      return null;
    }
    return nextLinearQuestionId(survey, currentIndex, answers);
  }
  if (destination.kind === "section") {
    const sectionStart = firstQuestionIdInSection(survey, destination.sectionId);
    if (!sectionStart) {
      return null;
    }
    if (isUnmatchedBranchArm(survey, sectionStart, answers)) {
      const startIndex = getQuestionIndexMap(survey).get(sectionStart);
      if (startIndex === undefined) {
        return null;
      }
      // Section's first question belongs to another branch arm — continue after it.
      return nextLinearQuestionId(survey, startIndex, answers);
    }
    return sectionStart;
  }
  return destination.questionId;
}

export function resolveNextQuestion(
  survey: SurveyDefinition,
  currentQuestionId: string,
  answers: AnswersByQuestionId,
): ResolveNextQuestionResult {
  const idxMap = getQuestionIndexMap(survey);
  const currentIndex = idxMap.get(currentQuestionId);
  if (currentIndex === undefined) {
    return { nextQuestionId: null, endSurvey: true };
  }

  const branchingMap = getBranchingMap(survey);
  const branching = branchingMap.get(currentQuestionId);

  if (branching) {
    for (const rule of branching.rules) {
      if (evaluateGroup(answers, rule.when)) {
        const nextFromRule = resolveDestination(
          survey,
          currentQuestionId,
          rule.destination,
          answers,
        );
        return {
          nextQuestionId: nextFromRule,
          endSurvey: nextFromRule === null,
          matchedRuleId: rule.id,
        };
      }
    }
    if (branching.defaultDestination) {
      const fallback = resolveDestination(
        survey,
        currentQuestionId,
        branching.defaultDestination,
        answers,
      );
      return { nextQuestionId: fallback, endSurvey: fallback === null };
    }
  }

  const nextLinear = nextLinearQuestionId(survey, currentIndex, answers);
  if (!nextLinear) {
    return { nextQuestionId: null, endSurvey: true };
  }
  return { nextQuestionId: nextLinear, endSurvey: false };
}

function buildStaticEdges(survey: SurveyDefinition): Map<string, Set<string | null>> {
  const edgeMap = new Map<string, Set<string | null>>();
  const idxMap = getQuestionIndexMap(survey);
  const branchingMap = getBranchingMap(survey);

  for (const question of survey.questions) {
    const edges = new Set<string | null>();
    const branching = branchingMap.get(question.id);
    const index = idxMap.get(question.id)!;

    // Static graph: ignore answer-dependent skips (empty answers).
    const emptyAnswers: AnswersByQuestionId = {};
    if (branching) {
      for (const rule of branching.rules) {
        edges.add(
          resolveDestination(survey, question.id, rule.destination, emptyAnswers),
        );
      }
      if (branching.defaultDestination) {
        edges.add(
          resolveDestination(
            survey,
            question.id,
            branching.defaultDestination,
            emptyAnswers,
          ),
        );
      }
    }

    if (edges.size === 0) {
      edges.add(nextLinearQuestionId(survey, index, emptyAnswers));
    }

    edgeMap.set(question.id, edges);
  }

  return edgeMap;
}

function pushSectionDestinationIssues(
  issues: BranchingIssue[],
  survey: SurveyDefinition,
  questionId: string,
  ruleId: string | undefined,
  sectionId: string,
): void {
  const knownSection =
    survey.sections?.some((section) => section.id === sectionId) ||
    survey.questions.some((question) => question.sectionId === sectionId);
  if (!knownSection) {
    issues.push({
      code: "UNKNOWN_DESTINATION_SECTION",
      severity: "error",
      questionId,
      ruleId,
      message: ruleId
        ? `Rule "${ruleId}" points to unknown section "${sectionId}".`
        : `Default destination points to unknown section "${sectionId}".`,
    });
    return;
  }
  if (!firstQuestionIdInSection(survey, sectionId)) {
    issues.push({
      code: "EMPTY_SECTION_DESTINATION",
      severity: "error",
      questionId,
      ruleId,
      message: ruleId
        ? `Rule "${ruleId}" jumps to section "${sectionId}", which has no questions.`
        : `Default destination jumps to section "${sectionId}", which has no questions.`,
    });
  }
}

export function validateBranching(survey: SurveyDefinition): BranchingIssue[] {
  const issues: BranchingIssue[] = [];
  const idxMap = getQuestionIndexMap(survey);
  const edges = buildStaticEdges(survey);

  for (const branching of survey.branching) {
    const sourceIndex = idxMap.get(branching.questionId);
    if (sourceIndex === undefined) {
      issues.push({
        code: "UNKNOWN_SOURCE_QUESTION",
        severity: "error",
        questionId: branching.questionId,
        message: `Branching source question "${branching.questionId}" does not exist.`,
      });
      continue;
    }

    if (branching.rules.length === 0 && !branching.defaultDestination) {
      issues.push({
        code: "MISSING_RULES",
        severity: "warning",
        questionId: branching.questionId,
        message: `Question "${branching.questionId}" has branching enabled but no rules.`,
      });
    }

    for (let ruleIndex = 0; ruleIndex < branching.rules.length; ruleIndex += 1) {
      const rule = branching.rules[ruleIndex];
      if (
        rule.when.conditions.length === 0 &&
        ruleIndex < branching.rules.length - 1
      ) {
        issues.push({
          code: "ALWAYS_RULE_SHADOWS",
          severity: "warning",
          questionId: branching.questionId,
          ruleId: rule.id,
          message: `Unconditional rule "${rule.id}" is not last, so later rules never run.`,
        });
      }

      for (const condition of rule.when.conditions) {
        const referencedIdx = idxMap.get(condition.questionId);
        if (referencedIdx === undefined) {
          issues.push({
            code: "UNKNOWN_CONDITION_QUESTION",
            severity: "error",
            questionId: branching.questionId,
            ruleId: rule.id,
            message: `Rule "${rule.id}" references unknown question "${condition.questionId}".`,
          });
          continue;
        }
        // Allow conditions on the current question; only block forward references.
        if (referencedIdx > sourceIndex) {
          issues.push({
            code: "NON_PRIOR_CONDITION_REFERENCE",
            severity: "error",
            questionId: branching.questionId,
            ruleId: rule.id,
            message: `Rule "${rule.id}" references non-prior question "${condition.questionId}".`,
          });
        }
      }

      if (
        rule.destination.kind === "question" &&
        !idxMap.has(rule.destination.questionId)
      ) {
        issues.push({
          code: "UNKNOWN_DESTINATION_QUESTION",
          severity: "error",
          questionId: branching.questionId,
          ruleId: rule.id,
          message: `Rule "${rule.id}" points to unknown destination "${rule.destination.questionId}".`,
        });
      }

      if (rule.destination.kind === "section") {
        pushSectionDestinationIssues(
          issues,
          survey,
          branching.questionId,
          rule.id,
          rule.destination.sectionId,
        );
      }
    }

    if (branching.defaultDestination?.kind === "question") {
      if (!idxMap.has(branching.defaultDestination.questionId)) {
        issues.push({
          code: "UNKNOWN_DESTINATION_QUESTION",
          severity: "error",
          questionId: branching.questionId,
          message: `Default destination points to unknown question "${branching.defaultDestination.questionId}".`,
        });
      }
    }
    if (branching.defaultDestination?.kind === "section") {
      pushSectionDestinationIssues(
        issues,
        survey,
        branching.questionId,
        undefined,
        branching.defaultDestination.sectionId,
      );
    }
  }

  // Reachability from first question.
  const first = survey.questions[0];
  if (first) {
    const visited = new Set<string>();
    const stack = [first.id];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current)) {
        continue;
      }
      visited.add(current);
      const next = edges.get(current);
      for (const neighbor of next ?? []) {
        if (neighbor && !visited.has(neighbor)) {
          stack.push(neighbor);
        }
      }
    }

    for (const q of survey.questions) {
      if (!visited.has(q.id)) {
        issues.push({
          code: "UNREACHABLE_QUESTION",
          severity: "warning",
          questionId: q.id,
          message: `Question "${q.id}" may be unreachable from survey start.`,
        });
      }
    }
  }

  // Cycle detection (ignoring null=end).
  const color = new Map<string, 0 | 1 | 2>();
  for (const q of survey.questions) {
    color.set(q.id, 0);
  }

  function dfs(node: string, path: string[]): void {
    color.set(node, 1);
    for (const neighbor of edges.get(node) ?? []) {
      if (!neighbor) {
        continue;
      }
      const state = color.get(neighbor) ?? 0;
      if (state === 0) {
        dfs(neighbor, [...path, neighbor]);
      } else if (state === 1) {
        issues.push({
          code: "POTENTIAL_LOOP",
          severity: "warning",
          questionId: node,
          message: `Potential loop detected in branching path: ${[...path, neighbor].join(" -> ")}.`,
        });
      }
    }
    color.set(node, 2);
  }

  for (const q of survey.questions) {
    if ((color.get(q.id) ?? 0) === 0) {
      dfs(q.id, [q.id]);
    }
  }

  return issues;
}

