import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSurveyClientDraft,
  readSurveyClientDraft,
  structureKeyForQuestions,
  writeSurveyClientDraft,
} from "../../lib/survey/client-draft";
import { reconcileDraftAnswers } from "../../lib/survey/draft-reconcile";

test("structureKeyForQuestions changes when questions change", () => {
  assert.equal(structureKeyForQuestions(["q1", "q2"]), "q1|q2");
  assert.notEqual(
    structureKeyForQuestions(["q1", "q2"]),
    structureKeyForQuestions(["q1", "q2", "q3"]),
  );
});

test("reconcileDraftAnswers drops removed questions and keeps survivors", () => {
  const { answers, droppedKeys } = reconcileDraftAnswers(
    { q1: "a", q2: "b", q2__other: "x", q3: "c" },
    ["q1", "q3"],
  );
  assert.deepEqual(answers, { q1: "a", q3: "c" });
  assert.deepEqual(droppedKeys.sort(), ["q2", "q2__other"]);
});

test("client draft round-trips in localStorage when available", () => {
  if (typeof globalThis.localStorage === "undefined") {
    return;
  }
  clearSurveyClientDraft("draft-test");
  writeSurveyClientDraft({
    version: 1,
    surveyId: "draft-test",
    structureKey: "q1|q2",
    mode: "section",
    step: "questions",
    answers: { q1: "yes", q2: "no" },
    rankingConfirmed: {},
    currentId: null,
    history: [],
    sectionIndex: 1,
    sectionHistory: [0],
    startedAt: "2026-03-11T10:00:00.000Z",
    attemptId: "att-1",
    device: "mobile",
    updatedAt: new Date().toISOString(),
  });
  // Structure changed: q2 removed — draft still restores with reconciled answers.
  const restored = readSurveyClientDraft("draft-test", ["q1"]);
  assert.equal(restored?.draft.answers.q1, "yes");
  assert.equal(restored?.draft.answers.q2, undefined);
  assert.equal(restored?.structureChanged, true);
  clearSurveyClientDraft("draft-test");
});

test("client draft older than 90 days is dropped", () => {
  if (typeof globalThis.localStorage === "undefined") {
    return;
  }
  clearSurveyClientDraft("draft-expired");
  writeSurveyClientDraft({
    version: 1,
    surveyId: "draft-expired",
    structureKey: "q1",
    mode: "section",
    step: "questions",
    answers: { q1: "yes" },
    rankingConfirmed: {},
    currentId: null,
    history: [],
    sectionIndex: 0,
    sectionHistory: [],
    startedAt: "2026-01-01T10:00:00.000Z",
    attemptId: "att-old",
    device: "desktop",
    updatedAt: "2026-01-01T10:05:00.000Z",
  });
  assert.equal(readSurveyClientDraft("draft-expired", ["q1"]), null);
});
