import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GDPR_NOTICE,
  evaluateSurveyAccess,
  formatSurveyDate,
  welcomeScheduleDisplay,
  gdprNoticeParagraphs,
  isSurveyContactEmail,
  normalizeSurveyContacts,
  normalizeSurveySettings,
  screenOutMessageDisplay,
  DEFAULT_SCREEN_OUT_MESSAGE,
  surveyContactIssues,
  withSurveySettings,
} from "../../lib/survey/settings";
import { duplicateSurveyRecord, createSurveyRecord } from "../../lib/survey/create-survey";
import { resetSurveyCatalogStoreForTests } from "../../lib/survey/catalog-store";
import { validateSurveyDraft } from "../../lib/survey/survey-draft";

test("normalizeSurveySettings fills defaults and clamps defaultMode", () => {
  const settings = normalizeSurveySettings(
    { consent: "Custom consent", defaultMode: "single" },
    ["all"],
  );
  assert.equal(settings.consent, "Custom consent");
  assert.equal(settings.defaultMode, "section");
  assert.equal(settings.showProgress, true);
  assert.equal(settings.progressiveWithinSection, true);
  assert.equal(settings.gdprNotice, DEFAULT_GDPR_NOTICE);
  assert.deepEqual(settings.contacts, []);
  assert.equal(settings.estimatedDuration, "");
});

test("normalizeSurveySettings keeps an approximate duration and trims blank text", () => {
  assert.equal(
    normalizeSurveySettings({ estimatedDuration: "  Approximately 15 minutes  " })
      .estimatedDuration,
    "Approximately 15 minutes",
  );
  assert.equal(normalizeSurveySettings({ estimatedDuration: "   " }).estimatedDuration, "");
});

test("normalizeSurveySettings keeps an optional screen-out message", () => {
  assert.equal(normalizeSurveySettings({}).screenOutMessage, "");
  assert.equal(
    normalizeSurveySettings({
      screenOutMessage: "  You do not meet the study criteria.  ",
    }).screenOutMessage,
    "You do not meet the study criteria.",
  );
  assert.equal(screenOutMessageDisplay(""), DEFAULT_SCREEN_OUT_MESSAGE);
  assert.equal(
    screenOutMessageDisplay("You do not meet the study criteria."),
    "You do not meet the study criteria.",
  );
});

test("normalizeSurveySettings keeps a saved GDPR notice and restores blank text", () => {
  const custom = normalizeSurveySettings({
    gdprNotice: "Custom controller notice.\n\nCustom retention notice.",
  });
  assert.equal(custom.gdprNotice, "Custom controller notice.\n\nCustom retention notice.");
  assert.deepEqual(gdprNoticeParagraphs(custom.gdprNotice), [
    "Custom controller notice.",
    "Custom retention notice.",
  ]);
  assert.equal(normalizeSurveySettings({ gdprNotice: "   " }).gdprNotice, DEFAULT_GDPR_NOTICE);
});

test("normalizeSurveySettings keeps saved privacy notes and complete contacts", () => {
  const settings = normalizeSurveySettings({
    privacy: "Saved researcher privacy text.",
    contacts: [
      { name: "Ada Lovelace", email: "Ada@Example.org" },
      { name: "Incomplete", email: "" },
      { name: "Ada Again", email: "ada@example.org" },
    ],
  });
  assert.equal(settings.privacy, "Saved researcher privacy text.");
  assert.deepEqual(settings.contacts, [
    { name: "Ada Lovelace", email: "ada@example.org" },
  ]);
  assert.deepEqual(
    normalizeSurveyContacts([{ name: "  ", email: "bad" }]),
    [],
  );
  assert.equal(isSurveyContactEmail("nitish.patkar@fhnw.ch"), true);
  assert.equal(isSurveyContactEmail("not-an-email"), false);
  assert.equal(isSurveyContactEmail("name@example"), false);
  assert.equal(
    surveyContactIssues([{ name: "Ada", email: "ada@example" }])[0]?.message,
    "Enter a valid email address, for example name@example.org.",
  );
});

test("evaluateSurveyAccess blocks draft, closed, dates, and limits", () => {
  const settings = normalizeSurveySettings({
    openDate: "2026-12-01",
    closeDate: "2026-12-20",
    responseLimit: "2",
  });

  assert.equal(
    evaluateSurveyAccess({
      status: "draft",
      settings,
      responseCount: 0,
      today: "2026-12-05",
    }).reason,
    "draft",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "closed",
      settings,
      responseCount: 0,
      today: "2026-12-05",
    }).reason,
    "closed",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "pilot",
      settings,
      responseCount: 99,
      today: "2026-11-20",
    }).accepting,
    true,
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "open",
      settings,
      responseCount: 0,
      today: "2026-11-20",
    }).reason,
    "before_open",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "open",
      settings,
      responseCount: 0,
      today: "2026-11-20",
    }).message,
    "This survey opens on 1 December 2026.",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "open",
      settings,
      responseCount: 0,
      today: "2026-12-25",
    }).reason,
    "after_close",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "open",
      settings,
      responseCount: 0,
      today: "2026-12-25",
    }).message,
    "This survey closed on 20 December 2026.",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "open",
      settings,
      responseCount: 2,
      today: "2026-12-05",
    }).reason,
    "limit_reached",
  );
  assert.equal(
    evaluateSurveyAccess({
      status: "open",
      settings,
      responseCount: 1,
      today: "2026-12-05",
    }).accepting,
    true,
  );
});

test("validateSurveyDraft persists settings on save payload", () => {
  resetSurveyCatalogStoreForTests();
  const survey = createSurveyRecord({ title: "Settings Survey" });
  const result = validateSurveyDraft({
    ...survey,
    questions: [
      {
        id: "q1",
        type: "short_text",
        prompt: "Starter question",
        required: false,
      },
    ],
    layout: [{ type: "question", id: "q1" }],
    settings: {
      consent: "Updated consent",
      gdprNotice: "Saved GDPR notice for this study.",
      accessPassword: "secret",
      openDate: "2026-11-01",
      defaultMode: "single",
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.survey?.settings?.consent, "Updated consent");
  assert.equal(result.survey?.settings?.gdprNotice, "Saved GDPR notice for this study.");
  assert.equal(result.survey?.settings?.accessPassword, "secret");
  assert.equal(result.survey?.settings?.defaultMode, "section");
});

test("welcome schedule uses readable live dates and stays off during pilot", () => {
  assert.equal(formatSurveyDate("2026-03-20"), "20 March 2026");
  assert.equal(formatSurveyDate("not-a-date"), null);
  assert.deepEqual(welcomeScheduleDisplay("open", "2026-03-01", "2026-03-20"), {
    label: "Open from:",
    value: "1 March 2026 until 20 March 2026",
  });
  assert.deepEqual(welcomeScheduleDisplay("open", "", "2026-03-20"), {
    label: "Open until:",
    value: "20 March 2026",
  });
  assert.deepEqual(welcomeScheduleDisplay("open", "2026-03-01", ""), {
    label: "Open from:",
    value: "1 March 2026",
  });
  assert.equal(welcomeScheduleDisplay("pilot", "2026-03-01", "2026-03-20"), null);
  assert.equal(welcomeScheduleDisplay("draft", "", "2026-03-20"), null);
});

test("duplicateSurveyRecord creates draft copy with new id", () => {
  resetSurveyCatalogStoreForTests();
  const source = createSurveyRecord({ title: "Original", template: "pilot" });
  const copy = duplicateSurveyRecord(withSurveySettings(source));
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.status, "draft");
  assert.match(copy.title, /\(copy\)$/);
  assert.equal(copy.questions.length, source.questions.length);
});
