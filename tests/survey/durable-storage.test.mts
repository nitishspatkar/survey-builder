import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteSurveyDraft,
  getSurveyDraft,
  resetDraftsForTests,
  saveSurveyDraft,
} from "../../lib/survey/drafts";
import {
  createFileResponseStorage,
  resetFileResponseStorageForTests,
} from "../../lib/survey/storage/file";
import {
  getConfiguredStorageProviderName,
  resetResponseStorageProviderCache,
} from "../../lib/survey/storage";

test("file response storage keeps creates across provider instances in-memory map", async () => {
  process.env.SURVEY_RESPONSES_PERSIST = "0";
  resetFileResponseStorageForTests();
  const provider = createFileResponseStorage();
  assert.equal(provider.name, "file");
  const created = await provider.create({
    surveyId: "durable-survey",
    mode: "all",
    questionIds: ["q1"],
    answers: { q1: "hello" },
    pilot: true,
    device: "desktop",
  });
  assert.equal((await provider.list("durable-survey")).length, 1);
  assert.equal((await provider.getById("durable-survey", created.id))?.answers.q1, "hello");
  assert.equal(await provider.count("durable-survey"), 1);
});

test("drafts save, load, and delete by attempt", () => {
  process.env.SURVEY_DRAFTS_PERSIST = "0";
  resetDraftsForTests();
  saveSurveyDraft({
    surveyId: "s1",
    attemptId: "a1",
    structureKey: "q1",
    mode: "section",
    step: "questions",
    answers: { q1: "x" },
    rankingConfirmed: {},
    currentId: "q1",
    history: [],
    sectionIndex: 0,
    sectionHistory: [],
    startedAt: "2026-03-11T10:00:00.000Z",
    device: "mobile",
  });
  assert.equal(getSurveyDraft("s1", "a1")?.answers.q1, "x");
  assert.equal(deleteSurveyDraft("s1", "a1"), true);
  assert.equal(getSurveyDraft("s1", "a1"), null);
});

test("drafts older than 90 days are not restored", () => {
  process.env.SURVEY_DRAFTS_PERSIST = "0";
  resetDraftsForTests();
  saveSurveyDraft({
    surveyId: "s1",
    attemptId: "a-old",
    structureKey: "q1",
    mode: "section",
    step: "questions",
    answers: { q1: "old" },
    rankingConfirmed: {},
    currentId: "q1",
    history: [],
    sectionIndex: 0,
    sectionHistory: [],
    startedAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:05:00.000Z",
    device: "desktop",
  });
  assert.equal(getSurveyDraft("s1", "a-old"), null);
});

test("configured provider recognizes file", () => {
  process.env.RESPONSE_STORAGE_PROVIDER = "file";
  resetResponseStorageProviderCache();
  assert.equal(getConfiguredStorageProviderName(), "file");
  process.env.RESPONSE_STORAGE_PROVIDER = "memory";
  resetResponseStorageProviderCache();
});
