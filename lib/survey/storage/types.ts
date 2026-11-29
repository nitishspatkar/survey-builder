import type { PresentationMode } from "../catalog";
import type { SurveyAnswers } from "../runtime";

export type SurveyResponseRecord = {
  id: string;
  surveyId: string;
  submittedAt: string;
  answers: SurveyAnswers;
  mode: PresentationMode;
  excluded: boolean;
};

export type CreateSurveyResponseInput = {
  surveyId: string;
  answers: SurveyAnswers;
  mode: PresentationMode;
  questionIds: string[];
};

export type ResponseStorageProvider = {
  readonly name: "memory" | "google_sheets";
  create(input: CreateSurveyResponseInput): Promise<SurveyResponseRecord>;
  list(surveyId: string): Promise<SurveyResponseRecord[]>;
  count(surveyId: string): Promise<number>;
  getById(surveyId: string, responseId: string): Promise<SurveyResponseRecord | null>;
  update(
    surveyId: string,
    responseId: string,
    patch: { excluded?: boolean },
  ): Promise<SurveyResponseRecord | null>;
  delete(surveyId: string, responseId: string): Promise<boolean>;
};
