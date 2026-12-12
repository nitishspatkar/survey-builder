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
  | { kind: "meta"; text: string }
  | { kind: "paragraph"; text: string }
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

function statusLabel(status: SurveyRecord["status"]): string {
  if (status === "open") {
    return "Published";
  }
  if (status === "pilot") {
    return "Pilot";
  }
  if (status === "closed") {
    return "Closed";
  }
  return "Draft";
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

function questionDetails(question: SurveyQuestion): string[] {
  const details: string[] = [];
  if (question.type === "single_choice") {
    details.push(
      question.display === "toggle" ? "Shown as a Yes/No toggle." : "Participants choose one option.",
    );
    for (const option of question.options) {
      details.push(option);
    }
    if (question.allowOther) {
      details.push("Other (please specify)");
    }
    return details;
  }
  if (question.type === "multiple_choice") {
    const limits: string[] = [];
    if (question.minSelections) {
      limits.push(`at least ${question.minSelections}`);
    }
    if (question.maxSelections) {
      limits.push(`at most ${question.maxSelections}`);
    }
    details.push(
      limits.length > 0
        ? `Participants may select ${limits.join(" and ")}.`
        : "Participants may select more than one option.",
    );
    for (const option of question.options) {
      details.push(option);
    }
    if (question.allowOther) {
      details.push("Other (please specify)");
    }
    return details;
  }
  if (question.type === "likert") {
    const labels = [question.minLabel, question.maxLabel].filter(Boolean).join(" → ");
    details.push(
      `Scale ${question.scaleMin} to ${question.scaleMax}${labels ? ` (${labels})` : ""}.`,
    );
    return details;
  }
  if (question.type === "numeric") {
    if (question.min !== undefined || question.max !== undefined) {
      details.push(
        `Allowed range: ${question.min ?? "no minimum"} to ${question.max ?? "no maximum"}.`,
      );
    }
    return details;
  }
  if (question.type === "short_text" || question.type === "long_text") {
    if (question.type === "short_text" && question.textFormat === "email") {
      details.push("Email address.");
    }
    if (question.minLength !== undefined || question.maxLength !== undefined) {
      details.push(
        `Length: ${question.minLength ?? 0} to ${question.maxLength ?? "no maximum"} characters.`,
      );
    }
    return details;
  }
  if (question.type === "ranking") {
    details.push("Participants rank these items:");
    details.push(...question.options);
    return details;
  }
  if (question.type === "matrix") {
    details.push(
      question.selectionMode === "multiple"
        ? "Participants may select more than one column in each row."
        : "Participants choose one column in each row.",
    );
    details.push(`Rows: ${question.rows.join("; ")}`);
    details.push(`Columns: ${question.columns.join("; ")}`);
    return details;
  }
  if (question.type === "file_upload") {
    details.push(
      `Participants may upload up to ${question.maxFiles} file${question.maxFiles === 1 ? "" : "s"}.`,
    );
  }
  return details;
}

function pushParagraphs(blocks: InstrumentBlock[], text: string): void {
  for (const paragraph of plainInstrumentText(text).split(/\n{2,}/)) {
    const trimmed = paragraph.trim();
    if (trimmed) {
      blocks.push({ kind: "paragraph", text: trimmed });
    }
  }
}

export function buildInstrumentDocument(
  survey: SurveyRecord,
  generatedAt = new Date(),
): InstrumentDocument {
  const normalized = withSurveySettings(survey);
  const structure = reconcileSurveyStructure(normalized);
  const questions = new Map(structure.questions.map((question) => [question.id, question]));
  const sections = new Map(structure.sections.map((section) => [section.id, section]));
  const branching = new Map(normalized.branching.map((entry) => [entry.questionId, entry]));
  const blocks: InstrumentBlock[] = [];

  blocks.push({ kind: "heading", text: plainInstrumentText(normalized.title) || normalized.id });
  blocks.push({
    kind: "meta",
    text: `Survey instrument as saved on Gitter Survey Builder · ${statusLabel(normalized.status)} · ${generatedAt.toISOString().slice(0, 10)}`,
  });
  blocks.push({
    kind: "meta",
    text: "This file is generated from the current saved survey, not from an earlier uploaded document.",
  });

  if (plainInstrumentText(normalized.description)) {
    blocks.push({ kind: "subheading", text: "Introduction" });
    pushParagraphs(blocks, normalized.description);
  }

  blocks.push({ kind: "subheading", text: "Welcome and consent" });
  pushParagraphs(blocks, normalized.settings.consent);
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
        pushParagraphs(blocks, section.description);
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
      kind: "meta",
      text: `${TYPE_LABELS[question.type]} · ${question.required ? "Required" : "Optional"}`,
    });
    if (question.description) {
      pushParagraphs(blocks, question.description);
    }
    for (const detail of questionDetails(question)) {
      blocks.push({ kind: "bullet", text: plainInstrumentText(detail) || detail });
    }
    for (const line of branchingLines(branching.get(question.id), questions, sections)) {
      blocks.push({ kind: "bullet", text: line });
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
