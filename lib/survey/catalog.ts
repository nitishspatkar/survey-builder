import type { QuestionBranching, QuestionType, SurveyDefinition } from "./branching";
import type { SurveySettings } from "./settings";

export type SurveyStatus = "draft" | "pilot" | "open" | "closed";
export type PresentationMode = "all" | "single" | "section";
export type { SurveySettings };

export const PRESENTATION_MODES: PresentationMode[] = ["all", "single", "section"];

export function parsePresentationMode(value: unknown): PresentationMode | null {
  if (value === "all" || value === "single" || value === "section") {
    return value;
  }
  return null;
}

type QuestionBase = {
  id: string;
  type: QuestionType;
  prompt: string;
  description?: string;
  required: boolean;
  sectionId?: string;
};

export type SingleChoiceQuestion = QuestionBase & {
  type: "single_choice";
  options: string[];
  allowOther?: boolean;
  /**
   * "toggle" renders a two-option Yes/No-style control instead of a radio list.
   * Requires exactly two options (Other is ignored while toggle is active).
   */
  display?: "list" | "toggle";
};

export type MultipleChoiceQuestion = QuestionBase & {
  type: "multiple_choice";
  options: string[];
  minSelections?: number;
  maxSelections?: number;
  allowOther?: boolean;
};

export type SurveySection = {
  id: string;
  title: string;
  /** Optional intro shown to participants at the start of this section. */
  description?: string;
  /**
   * How questions appear inside this section in all/section modes.
   * inherit = use survey setting progressiveWithinSection.
   */
  reveal?: "inherit" | "all" | "progressive";
};

export type SurveyLayoutItem =
  | { type: "section"; id: string }
  | { type: "question"; id: string };

export type NumericQuestion = QuestionBase & {
  type: "numeric";
  min?: number;
  max?: number;
};

export type TextQuestion = QuestionBase & {
  type: "short_text" | "long_text";
  minLength?: number;
  maxLength?: number;
  /** Format check for short_text answers (long_text ignores this). */
  textFormat?: "plain" | "email";
};

export type LikertQuestion = QuestionBase & {
  type: "likert";
  scaleMin: number;
  scaleMax: number;
  minLabel?: string;
  maxLabel?: string;
};

export type RankingQuestion = QuestionBase & {
  type: "ranking";
  options: string[];
};

export type MatrixQuestion = QuestionBase & {
  type: "matrix";
  rows: string[];
  columns: string[];
  selectionMode?: "single" | "multiple";
};

export type FileUploadQuestion = QuestionBase & {
  type: "file_upload";
  /** Max files a participant may attach (1–3). */
  maxFiles: number;
};

export type SurveyQuestion =
  | SingleChoiceQuestion
  | MultipleChoiceQuestion
  | NumericQuestion
  | TextQuestion
  | LikertQuestion
  | RankingQuestion
  | MatrixQuestion
  | FileUploadQuestion;

export type SurveyRecord = {
  id: string;
  title: string;
  description: string;
  status: SurveyStatus;
  supportedModes: PresentationMode[];
  questions: SurveyQuestion[];
  branching: QuestionBranching[];
  sections?: SurveySection[];
  layout?: SurveyLayoutItem[];
  settings?: SurveySettings;
  /** Editable participant link name used in /s/{publicSlug}. The id link always keeps working. */
  publicSlug?: string;
  /** Former public slugs; they keep resolving (and redirect to the current slug). */
  previousPublicSlugs?: string[];
};

export function toBranchingSurveyDefinition(survey: SurveyRecord): SurveyDefinition {
  return {
    questions: survey.questions.map((q) => ({
      id: q.id,
      type: q.type,
      required: q.required,
      sectionId: q.sectionId,
    })),
    branching: survey.branching,
    sections: (survey.sections ?? []).map((section) => ({
      id: section.id,
      title: section.title,
    })),
  };
}
