import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  accessPasswordsMatch,
  createAccessPasswordCookieValue,
  requestHasAccessPassword,
  surveyRequiresAccessPassword,
  verifyAccessPasswordCookieValue,
} from "../../lib/survey/access-password";
import { sessionCanAccessSurvey } from "../../lib/auth/access";
import { createFileAppStateProvider } from "../../lib/app-state/file-provider";
import {
  listSurveysFromAppState,
  resetAppStateForTests,
  upsertSurveyInAppState,
} from "../../lib/app-state/runtime";
import { isDraftExpired } from "../../lib/survey/draft-retention";
import { validateSurveyAnswers } from "../../lib/survey/runtime";
import {
  mergeSurveyDraftWithExisting,
  validateSurveyDraft,
} from "../../lib/survey/survey-draft";
import { withSurveySettings } from "../../lib/survey/settings";
import { applyProgressiveReveal } from "../../lib/survey/progressive-reveal";
import {
  attemptSecretMatches,
  resetAttemptsForTests,
  startSurveyAttempt,
} from "../../lib/survey/attempts";
import { DEMO_SURVEY } from "../../lib/survey/demo-survey";
import type { SurveyQuestion } from "../../lib/survey/catalog";

process.env.AUTH_SESSION_SECRET = "test-session-secret-for-hardening";
process.env.SURVEY_ATTEMPTS_PERSIST = "0";

test("access password cookie is bound to the survey and expires", () => {
  assert.equal(surveyRequiresAccessPassword("open", { accessPassword: "secret" }), true);
  assert.equal(surveyRequiresAccessPassword("open", { accessPassword: "secret" }, true), false);
  assert.equal(accessPasswordsMatch("secret", "secret"), true);
  assert.equal(accessPasswordsMatch("secret", "other"), false);

  const now = Date.now();
  const value = createAccessPasswordCookieValue("survey-a", now);
  assert.equal(verifyAccessPasswordCookieValue("survey-a", value, now), true);
  assert.equal(verifyAccessPasswordCookieValue("survey-b", value, now), false);
  assert.equal(
    verifyAccessPasswordCookieValue("survey-a", value, now + 13 * 60 * 60 * 1000),
    false,
  );

  const request = new Request("http://localhost/api", {
    headers: { cookie: `gitter_survey_access_survey-a=${value}` },
  });
  assert.equal(
    requestHasAccessPassword(request, "survey-a", "open", { accessPassword: "secret" }),
    true,
  );
  assert.equal(
    requestHasAccessPassword(
      new Request("http://localhost/api"),
      "survey-a",
      "open",
      { accessPassword: "secret" },
    ),
    false,
  );
});

test("removed collaborators lose survey access even with an old session", () => {
  process.env.SUPER_ADMIN_EMAIL = "owner@example.org";
  process.env.SUPER_ADMIN_PASSWORD = "owner-password";
  resetAppStateForTests();
  assert.equal(
    sessionCanAccessSurvey(
      {
        email: "gone@example.org",
        role: "collaborator",
        displayName: "Gone",
        assignedSurveyIds: ["demo-survey"],
        exp: 1_900_000_000,
      },
      "demo-survey",
    ),
    false,
  );
});

test("corrupt app-state file is not treated as a missing snapshot", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "survey-builder-corrupt-"));
  const filePath = path.join(dir, "app-state.json");
  writeFileSync(filePath, "{not-json", "utf8");
  try {
    const provider = createFileAppStateProvider(filePath);
    assert.throws(() => provider.load(), /unreadable/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("partial survey save keeps privacy text, GDPR notice, and required flags", () => {
  const existing = withSurveySettings({
    ...DEMO_SURVEY,
    settings: {
      ...withSurveySettings(DEMO_SURVEY).settings,
      privacy: "Saved researcher privacy text.",
      gdprNotice: "Custom GDPR paragraph.",
      screenOutMessage: "Saved screen-out text.",
    },
    questions: DEMO_SURVEY.questions.map((question, index) =>
      index === 0 ? { ...question, required: true } : question,
    ),
  });
  const merged = mergeSurveyDraftWithExisting(
    {
      id: existing.id,
      title: existing.title,
      description: existing.description,
      status: existing.status,
      supportedModes: ["section"],
      questions: existing.questions.map((question) => {
        const { required: _required, ...rest } = question;
        return rest as SurveyQuestion;
      }),
      branching: existing.branching,
      settings: { consent: "Updated consent" },
    },
    existing,
  );
  const result = validateSurveyDraft(merged);
  assert.equal(result.ok, true);
  assert.equal(result.survey?.settings?.privacy, "Saved researcher privacy text.");
  assert.equal(result.survey?.settings?.gdprNotice, "Custom GDPR paragraph.");
  assert.equal(result.survey?.settings?.screenOutMessage, "Saved screen-out text.");
  assert.equal(result.survey?.settings?.consent, "Updated consent");
  assert.equal(result.survey?.questions[0]?.required, true);
});

test("required file upload is unanswered when the file list is empty", () => {
  const survey = {
    ...DEMO_SURVEY,
    questions: [
      {
        id: "q_upload",
        type: "file_upload" as const,
        prompt: "Upload a screenshot",
        required: true,
        maxFiles: 1,
      },
    ],
    branching: [],
  };
  const empty = validateSurveyAnswers(survey, { q_upload: { files: [] } }, "section");
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.q_upload);
});

test("progressive reveal continues past an unanswered optional question", () => {
  const questions: SurveyQuestion[] = [
    {
      id: "q1",
      type: "short_text",
      prompt: "Optional note",
      required: false,
    },
    {
      id: "q2",
      type: "short_text",
      prompt: "Required note",
      required: true,
    },
  ];
  assert.deepEqual(
    applyProgressiveReveal(questions, {}, true).map((question) => question.id),
    ["q1", "q2"],
  );
});

test("attempt secrets must match once a hash is stored", () => {
  resetAttemptsForTests();
  const attempt = startSurveyAttempt({
    surveyId: "s1",
    mode: "section",
    pilot: false,
  });
  assert.equal(attemptSecretMatches(attempt, attempt.accessSecret), true);
  assert.equal(attemptSecretMatches(attempt, "wrong"), false);
  assert.equal(attemptSecretMatches(attempt, ""), false);
});

test("invalid draft timestamps expire", () => {
  assert.equal(isDraftExpired("not-a-date"), true);
});

test("file provider still loads a valid snapshot", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "survey-builder-valid-"));
  const filePath = path.join(dir, "app-state.json");
  try {
    resetAppStateForTests(createFileAppStateProvider(filePath));
    upsertSurveyInAppState(structuredClone(DEMO_SURVEY));
    resetAppStateForTests(createFileAppStateProvider(filePath));
    assert.ok(listSurveysFromAppState().some((survey) => survey.id === DEMO_SURVEY.id));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
