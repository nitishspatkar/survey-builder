import {
  getSurveyFromAppState,
  listSurveysFromAppState,
  removeSurveyFromAppState,
  resetAppStateForTests,
  surveyExistsInAppState,
  upsertSurveyInAppState,
} from "@/lib/app-state/runtime";
import type { SurveyRecord } from "./catalog";
import { DEMO_SURVEY } from "./demo-survey";
import { withSurveySettings } from "./settings";

function normalize(survey: SurveyRecord | null): SurveyRecord | null {
  return survey ? withSurveySettings(survey) : null;
}

export function getSurveyRecordById(surveyId: string): SurveyRecord | null {
  return normalize(getSurveyFromAppState(surveyId));
}

export function listSurveyRecords(): SurveyRecord[] {
  return listSurveysFromAppState().map((survey) => withSurveySettings(survey));
}

export function upsertSurveyRecord(survey: SurveyRecord): SurveyRecord {
  return withSurveySettings(upsertSurveyInAppState(withSurveySettings(survey)));
}

export function deleteSurveyRecord(surveyId: string): boolean {
  return removeSurveyFromAppState(surveyId);
}

export function surveyIdExists(surveyId: string): boolean {
  return surveyExistsInAppState(surveyId);
}

export function resetSurveyCatalogStoreForTests(): void {
  resetAppStateForTests();
  // Unit tests rely on a known demo survey; production no longer auto-seeds it.
  upsertSurveyInAppState(structuredClone(DEMO_SURVEY));
}
