import { getSurveyRecordById } from "./catalog-store";
import { getResponseStorageProvider } from "./storage";
import type {
  CreateSurveyResponseInput,
  SurveyResponseRecord,
} from "./storage/types";

export type { SurveyResponseRecord } from "./storage/types";

export async function createSurveyResponse(input: {
  surveyId: string;
  answers: CreateSurveyResponseInput["answers"];
  mode: CreateSurveyResponseInput["mode"];
  pilot?: boolean;
  startedAt?: string;
  device?: CreateSurveyResponseInput["device"];
  staffTest?: boolean;
  submitTokenHash?: string;
}): Promise<SurveyResponseRecord> {
  const survey = getSurveyRecordById(input.surveyId);
  const questionIds = survey?.questions.map((question) => question.id) ?? [];
  return getResponseStorageProvider().create({
    ...input,
    questionIds,
    pilot: Boolean(input.pilot ?? survey?.status === "pilot"),
    startedAt: input.startedAt,
    device: input.device,
    staffTest: input.staffTest,
    submitTokenHash: input.submitTokenHash,
  });
}

export async function listSurveyResponses(
  surveyId: string,
): Promise<SurveyResponseRecord[]> {
  return getResponseStorageProvider().list(surveyId);
}

export async function getSurveyResponseCount(surveyId: string): Promise<number> {
  return getResponseStorageProvider().count(surveyId);
}

/** Live study submissions only: not pilot, not staff tests. */
export async function getLiveSurveyResponseCount(surveyId: string): Promise<number> {
  const responses = await listSurveyResponses(surveyId);
  return responses.filter((response) => !response.pilot && !response.staffTest).length;
}

export async function getSurveyResponseById(
  surveyId: string,
  responseId: string,
): Promise<SurveyResponseRecord | null> {
  return getResponseStorageProvider().getById(surveyId, responseId);
}

export async function updateSurveyResponse(
  surveyId: string,
  responseId: string,
  patch: { excluded?: boolean },
): Promise<SurveyResponseRecord | null> {
  return getResponseStorageProvider().update(surveyId, responseId, patch);
}

export async function deleteSurveyResponse(
  surveyId: string,
  responseId: string,
): Promise<boolean> {
  return getResponseStorageProvider().delete(surveyId, responseId);
}

export async function deleteSurveyResponses(surveyId: string): Promise<void> {
  const responses = await listSurveyResponses(surveyId);
  for (const response of responses) {
    await deleteSurveyResponse(surveyId, response.id);
  }
}
