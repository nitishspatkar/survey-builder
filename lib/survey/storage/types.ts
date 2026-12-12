import type { PresentationMode } from "../catalog";
import type { ClientDeviceClass } from "../client-draft";
import type { SurveyAnswers } from "../runtime";

export type SurveyResponseRecord = {
  id: string;
  surveyId: string;
  submittedAt: string;
  /** ISO timestamp when the participant left the welcome screen and started answering. */
  startedAt?: string;
  /** Elapsed milliseconds from startedAt to submittedAt (server-computed). */
  durationMs?: number;
  answers: SurveyAnswers;
  mode: PresentationMode;
  excluded: boolean;
  /** True when the survey was in pilot status at submit time. */
  pilot: boolean;
  /** Best-effort mobile vs desktop classification from the participant browser. */
  device?: ClientDeviceClass;
  /** Admin or collaborator test run. Excluded from Pilot and Live panels. */
  staffTest?: boolean;
  /** Hash of a browser token used to block a second live submit. */
  submitTokenHash?: string;
};

export type CreateSurveyResponseInput = {
  surveyId: string;
  answers: SurveyAnswers;
  mode: PresentationMode;
  questionIds: string[];
  pilot?: boolean;
  startedAt?: string;
  device?: ClientDeviceClass;
  staffTest?: boolean;
  submitTokenHash?: string;
};

export type ResponseStorageProvider = {
  readonly name: "memory" | "google_sheets" | "file";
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
