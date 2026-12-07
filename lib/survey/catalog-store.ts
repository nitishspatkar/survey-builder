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

/**
 * True when `ref` is already used as an id, public slug, or retired slug of a
 * survey other than `exceptSurveyId`. Keeps every /s/{ref} unambiguous.
 */
export function publicRefTaken(ref: string, exceptSurveyId?: string): boolean {
  return listSurveysFromAppState().some(
    (survey) =>
      survey.id !== exceptSurveyId &&
      (survey.id === ref ||
        survey.publicSlug === ref ||
        (survey.previousPublicSlugs ?? []).includes(ref)),
  );
}

/**
 * Resolve a participant link segment: current public slug, then survey id,
 * then a retired slug. All of them keep working so shared links never break.
 */
export function getSurveyRecordByPublicRef(ref: string): SurveyRecord | null {
  const surveys = listSurveysFromAppState();
  const match =
    surveys.find((survey) => survey.publicSlug === ref) ??
    surveys.find((survey) => survey.id === ref) ??
    surveys.find((survey) => (survey.previousPublicSlugs ?? []).includes(ref)) ??
    null;
  return normalize(match);
}

export function resetSurveyCatalogStoreForTests(): void {
  resetAppStateForTests();
  // Unit tests rely on a known demo survey; production no longer auto-seeds it.
  upsertSurveyInAppState(structuredClone(DEMO_SURVEY));
}
