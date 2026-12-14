import type {
  SurveyQuestion,
  SurveyRecord,
  SurveySection,
} from "./catalog";
import type {
  BranchCondition,
  BranchDestination,
  QuestionBranching,
} from "./branching";
import { reconcileSurveyStructure } from "./layout";
import { gdprNoticeParagraphs, withSurveySettings } from "./settings";

export type InstrumentBlock =
  | { kind: "heading"; text: string }
  | { kind: "subheading"; text: string }
  | { kind: "label"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "sectionIntro"; text: string }
  | { kind: "note"; text: string }
  | { kind: "logic"; lines: string[] }
  | { kind: "choice"; marker: "circle" | "square"; text: string; writeIn?: boolean }
  | {
      kind: "likert";
      min: number;
      max: number;
      minLabel?: string;
      maxLabel?: string;
    }
  | { kind: "matrix"; rows: string[]; columns: string[]; multiple: boolean }
  | { kind: "rank"; index: number; text: string }
  | { kind: "answer"; lines: number }
  | { kind: "bullet"; text: string }
  | { kind: "spacer" };

export type InstrumentDocument = {
  title: string;
  filename: string;
  blocks: InstrumentBlock[];
};

const TYPE_LABELS: Record<SurveyQuestion["type"], string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
  likert: "Likert scale",
  numeric: "Numeric",
  short_text: "Short text",
  long_text: "Long text",
  ranking: "Ranking",
  matrix: "Matrix",
  file_upload: "File upload",
};

const OPERATOR_LABELS: Record<BranchCondition["operator"], string> = {
  equals: "is",
  not_equals: "is not",
  contains_option: "includes",
  not_contains_option: "does not include",
  greater_than: "is greater than",
  greater_or_equal: "is at least",
  less_than: "is less than",
  less_or_equal: "is at most",
  is_answered: "is answered",
  is_not_answered: "is not answered",
};

export function plainInstrumentText(value: string | undefined | null): string {
  if (!value) {
    return "";
  }
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_]{1,3}([^*_\n]+)[*_]{1,3}/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .trim();
}

export function instrumentFilename(survey: Pick<SurveyRecord, "id" | "title">): string {
  const slug = survey.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || survey.id}-instrument.pdf`;
}

function destinationLabel(
  destination: BranchDestination,
  questions: Map<string, SurveyQuestion>,
  sections: Map<string, SurveySection>,
): string {
  if (destination.kind === "end") {
    return "end the survey";
  }
  if (destination.kind === "next") {
    return "continue to the next question";
  }
  if (destination.kind === "section") {
    const section = sections.get(destination.sectionId);
    return section
      ? `go to section “${plainInstrumentText(section.title) || section.id}”`
      : `go to section ${destination.sectionId}`;
  }
  const question = questions.get(destination.questionId);
  return question
    ? `go to ${question.id}`
    : `go to ${destination.questionId}`;
}

function conditionLabel(
  condition: BranchCondition,
  questions: Map<string, SurveyQuestion>,
): string {
  const source = questions.get(condition.questionId);
  const subject = source ? source.id : condition.questionId;
  const operator = OPERATOR_LABELS[condition.operator];
  if (condition.operator === "is_answered" || condition.operator === "is_not_answered") {
    return `${subject} ${operator}`;
  }
  const value =
    condition.value === undefined || condition.value === null
      ? ""
      : ` “${String(condition.value)}”`;
  return `${subject} ${operator}${value}`;
}

function branchingLines(
  branching: QuestionBranching | undefined,
  questions: Map<string, SurveyQuestion>,
  sections: Map<string, SurveySection>,
): string[] {
  if (!branching) {
    return [];
  }
  const lines: string[] = [];
  for (const rule of branching.rules) {
    const joiner = rule.when.combinator === "any" ? " or " : " and ";
    const when = rule.when.conditions
      .map((condition) => conditionLabel(condition, questions))
      .join(joiner);
    lines.push(`If ${when}, ${destinationLabel(rule.destination, questions, sections)}.`);
  }
  if (branching.defaultDestination) {
    lines.push(
      `Otherwise, ${destinationLabel(branching.defaultDestination, questions, sections)}.`,
    );
  }
  return lines;
}

function pushQuestionAnswers(blocks: InstrumentBlock[], question: SurveyQuestion): void {
  if (question.type === "single_choice") {
    if (question.display === "toggle") {
      blocks.push({ kind: "note", text: "Shown as a Yes/No toggle." });
    }
    for (const option of question.options) {
      blocks.push({
        kind: "choice",
        marker: "circle",
        text: plainInstrumentText(option) || option,
      });
    }
    if (question.allowOther) {
      blocks.push({
        kind: "choice",
        marker: "circle",
        text: "Other (please specify)",
        writeIn: true,
      });
    }
    return;
  }
  if (question.type === "multiple_choice") {
    const limits: string[] = [];
    if (question.minSelections) {
      limits.push(`at least ${question.minSelections}`);
    }
    if (question.maxSelections) {
      limits.push(`at most ${question.maxSelections}`);
    }
    if (limits.length > 0) {
      blocks.push({
        kind: "note",
        text: `Select ${limits.join(" and ")}.`,
      });
    }
    for (const option of question.options) {
      blocks.push({
        kind: "choice",
        marker: "square",
        text: plainInstrumentText(option) || option,
      });
    }
    if (question.allowOther) {
      blocks.push({
        kind: "choice",
        marker: "square",
        text: "Other (please specify)",
        writeIn: true,
      });
    }
    return;
  }
  if (question.type === "likert") {
    blocks.push({
      kind: "likert",
      min: question.scaleMin,
      max: question.scaleMax,
      minLabel: question.minLabel,
      maxLabel: question.maxLabel,
    });
    return;
  }
  if (question.type === "numeric") {
    if (question.min !== undefined || question.max !== undefined) {
      blocks.push({
        kind: "note",
        text: `Allowed range: ${question.min ?? "no minimum"} to ${question.max ?? "no maximum"}.`,
      });
    }
    blocks.push({ kind: "answer", lines: 1 });
    return;
  }
  if (question.type === "short_text" || question.type === "long_text") {
    if (question.type === "short_text" && question.textFormat === "email") {
      blocks.push({ kind: "note", text: "Email address." });
    }
    if (question.minLength !== undefined || question.maxLength !== undefined) {
      blocks.push({
        kind: "note",
        text: `Length: ${question.minLength ?? 0} to ${question.maxLength ?? "no maximum"} characters.`,
      });
    }
    blocks.push({ kind: "answer", lines: question.type === "long_text" ? 3 : 1 });
    return;
  }
  if (question.type === "ranking") {
    question.options.forEach((option, index) => {
      blocks.push({
        kind: "rank",
        index: index + 1,
        text: plainInstrumentText(option) || option,
      });
    });
    return;
  }
  if (question.type === "matrix") {
    blocks.push({
      kind: "matrix",
      rows: question.rows.map((row) => plainInstrumentText(row) || row),
      columns: question.columns.map((column) => plainInstrumentText(column) || column),
      multiple: question.selectionMode === "multiple",
    });
    return;
  }
  if (question.type === "file_upload") {
    blocks.push({
      kind: "note",
      text: `Participants may upload up to ${question.maxFiles} file${question.maxFiles === 1 ? "" : "s"}.`,
    });
    blocks.push({ kind: "answer", lines: 2 });
  }
}

function pushParagraphs(
  blocks: InstrumentBlock[],
  text: string,
  kind: "paragraph" | "sectionIntro" = "paragraph",
): void {
  for (const paragraph of plainInstrumentText(text).split(/\n{2,}/)) {
    const trimmed = paragraph.trim();
    if (trimmed) {
      blocks.push({ kind, text: trimmed });
    }
  }
}

export function buildInstrumentDocument(
  survey: SurveyRecord,
  _generatedAt = new Date(),
): InstrumentDocument {
  const normalized = withSurveySettings(survey);
  const structure = reconcileSurveyStructure(normalized);
  const questions = new Map(structure.questions.map((question) => [question.id, question]));
  const sections = new Map(structure.sections.map((section) => [section.id, section]));
  const branching = new Map(normalized.branching.map((entry) => [entry.questionId, entry]));
  const blocks: InstrumentBlock[] = [];

  blocks.push({ kind: "heading", text: plainInstrumentText(normalized.title) || normalized.id });

  if (plainInstrumentText(normalized.description)) {
    blocks.push({ kind: "subheading", text: "Introduction" });
    pushParagraphs(blocks, normalized.description);
  }
  if (normalized.settings.estimatedDuration) {
    blocks.push({
      kind: "label",
      text: `Time required: ${normalized.settings.estimatedDuration}`,
    });
  }

  blocks.push({ kind: "subheading", text: "Welcome and consent" });
  pushParagraphs(blocks, normalized.settings.consent);
  if (normalized.settings.screenOutMessage) {
    blocks.push({ kind: "subheading", text: "Screen-out message" });
    pushParagraphs(blocks, normalized.settings.screenOutMessage);
  }
  blocks.push({ kind: "subheading", text: "Data protection" });
  for (const paragraph of gdprNoticeParagraphs(normalized.settings.gdprNotice)) {
    pushParagraphs(blocks, paragraph);
  }
  if (plainInstrumentText(normalized.settings.privacy)) {
    pushParagraphs(blocks, normalized.settings.privacy);
  }
  if (normalized.settings.contacts.length > 0) {
    blocks.push({ kind: "subheading", text: "Contact persons" });
    for (const contact of normalized.settings.contacts) {
      blocks.push({ kind: "bullet", text: `${contact.name} · ${contact.email}` });
    }
  }

  blocks.push({ kind: "subheading", text: "Questions" });
  let currentSectionId: string | null = null;
  let sawQuestion = false;

  for (const item of structure.layout) {
    if (item.type === "section") {
      const section = sections.get(item.id);
      currentSectionId = item.id;
      blocks.push({
        kind: "subheading",
        text: plainInstrumentText(section?.title) || item.id,
      });
      if (section?.description) {
        pushParagraphs(blocks, section.description, "sectionIntro");
      }
      continue;
    }

    const question = questions.get(item.id);
    if (!question) {
      continue;
    }
    sawQuestion = true;
    if (!currentSectionId && question.sectionId) {
      currentSectionId = question.sectionId;
    }
    blocks.push({
      kind: "heading",
      text: `${question.id}. ${plainInstrumentText(question.prompt) || "Untitled question"}`,
    });
    blocks.push({
      kind: "label",
      text: `${TYPE_LABELS[question.type]} · ${question.required ? "Required" : "Optional"}`,
    });
    if (question.description) {
      pushParagraphs(blocks, question.description);
    }
    pushQuestionAnswers(blocks, question);
    const logic = branchingLines(branching.get(question.id), questions, sections);
    if (logic.length > 0) {
      blocks.push({ kind: "logic", lines: logic });
    }
    blocks.push({ kind: "spacer" });
  }

  if (!sawQuestion) {
    blocks.push({ kind: "paragraph", text: "This survey has no questions yet." });
  }

  return {
    title: plainInstrumentText(normalized.title) || normalized.id,
    filename: instrumentFilename(normalized),
    blocks,
  };
}
