import test from "node:test";
import assert from "node:assert/strict";
import {
  resetSurveyCatalogStoreForTests,
  upsertSurveyRecord,
  getSurveyRecordById,
} from "../../lib/survey/catalog-store";
import { withSurveySettings } from "../../lib/survey/settings";
import { DEMO_SURVEY } from "../../lib/survey/demo-survey";
import {
  attemptSecretMatches,
  resetAttemptsForTests,
  startSurveyAttempt,
} from "../../lib/survey/attempts";
import { resetDraftsForTests, saveSurveyDraft, getSurveyDraft } from "../../lib/survey/drafts";
import { requestHasAccessPassword } from "../../lib/survey/access-password";
import {
  findLiveResponseBySubmitToken,
  isBrowserSubmitTokenUsed,
} from "../../lib/survey/browser-submit";
import { createSurveyResponse } from "../../lib/survey/responses";
import { resetResponseStorageProviderCache } from "../../lib/survey/storage";
import {
  mergeSurveyDraftWithExisting,
  validateSurveyDraft,
} from "../../lib/survey/survey-draft";

process.env.AUTH_SESSION_SECRET = "test-session-secret-for-routes";
process.env.SURVEY_ATTEMPTS_PERSIST = "0";
process.env.SURVEY_DRAFTS_PERSIST = "0";
process.env.RESPONSE_STORAGE_PROVIDER = "memory";
process.env.APP_STORAGE_PROVIDER = "memory";

function openDemo() {
  resetSurveyCatalogStoreForTests();
  resetAttemptsForTests();
  resetDraftsForTests();
  resetResponseStorageProviderCache();
  const survey = withSurveySettings({
    ...DEMO_SURVEY,
    status: "open",
    settings: {
      ...withSurveySettings(DEMO_SURVEY).settings,
      accessPassword: "gate-secret",
      privacy: "Saved privacy text.",
      gdprNotice: "Saved GDPR notice.",
    },
  });
  upsertSurveyRecord(survey);
  return survey;
}

test("password-protected live requests stay closed until the access cookie is present", () => {
  const survey = openDemo();
  assert.equal(
    requestHasAccessPassword(
      new Request("http://localhost/api"),
      survey.id,
      survey.status,
      survey.settings,
    ),
    false,
  );
});

test("draft writes require the attempt secret issued at start", () => {
  openDemo();
  const attempt = startSurveyAttempt({
    surveyId: "demo-survey",
    mode: "section",
    pilot: false,
  });
  assert.equal(attemptSecretMatches(attempt, "wrong-secret"), false);
  assert.equal(attemptSecretMatches(attempt, attempt.accessSecret), true);

  saveSurveyDraft({
    surveyId: "demo-survey",
    attemptId: attempt.id,
    structureKey: "q1_role",
    mode: "section",
    step: "questions",
    answers: { q1_role: "Student" },
    rankingConfirmed: {},
    currentId: "q1_role",
    history: [],
    sectionIndex: 0,
    sectionHistory: [],
    startedAt: attempt.startedAt,
  });
  assert.equal(getSurveyDraft("demo-survey", attempt.id)?.answers.q1_role, "Student");
});

test("a live browser token cannot submit twice", async () => {
  openDemo();
  await createSurveyResponse({
    surveyId: "demo-survey",
    answers: { q1_role: "Student" },
    mode: "section",
    submitTokenHash: "abc",
  });
  // browser-submit hashes the raw token; store the same hash the submit route uses.
  const { hashBrowserSubmitToken } = await import("../../lib/survey/browser-submit");
  await createSurveyResponse({
    surveyId: "demo-survey",
    answers: { q1_role: "Researcher" },
    mode: "section",
    submitTokenHash: hashBrowserSubmitToken("same-browser"),
  });
  assert.equal(await isBrowserSubmitTokenUsed("demo-survey", "same-browser"), true);
  assert.equal(await isBrowserSubmitTokenUsed("demo-survey", "other-browser"), false);
  const existing = await findLiveResponseBySubmitToken("demo-survey", "same-browser");
  assert.equal(existing?.answers.q1_role, "Researcher");
});

test("survey save without settings keeps the stored privacy and GDPR text", () => {
  const survey = openDemo();
  const merged = mergeSurveyDraftWithExisting(
    {
      id: survey.id,
      title: survey.title,
      description: survey.description,
      status: survey.status,
      supportedModes: ["section"],
      questions: survey.questions,
      branching: survey.branching,
      sections: survey.sections,
      layout: survey.layout,
    },
    survey,
  );
  const result = validateSurveyDraft(merged);
  assert.equal(result.ok, true);
  assert.equal(result.survey?.settings?.privacy, "Saved privacy text.");
  assert.equal(result.survey?.settings?.gdprNotice, "Saved GDPR notice.");
  const stored = getSurveyRecordById(survey.id);
  assert.equal(stored?.settings?.privacy, "Saved privacy text.");
});
