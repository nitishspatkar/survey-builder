import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSurveyClientDraft,
  readSurveyClientDraft,
  structureKeyForQuestions,
  writeSurveyClientDraft,
} from "../../lib/survey/client-draft";

test("structureKeyForQuestions changes when questions change", () => {
  assert.equal(structureKeyForQuestions(["q1", "q2"]), "q1|q2");
  assert.notEqual(
    structureKeyForQuestions(["q1", "q2"]),
    structureKeyForQuestions(["q1", "q2", "q3"]),
  );
});

test("client draft round-trips in sessionStorage when available", () => {
  if (typeof globalThis.sessionStorage === "undefined") {
    // Node test runner may not provide sessionStorage; skip.
    return;
  }
  clearSurveyClientDraft("draft-test");
  writeSurveyClientDraft({
    version: 1,
    surveyId: "draft-test",
    structureKey: "q1|q2",
    mode: "section",
    step: "questions",
    answers: { q1: "yes" },
    rankingConfirmed: {},
    currentId: null,
    history: [],
    sectionIndex: 1,
    sectionHistory: [0],
    startedAt: "2026-03-11T10:00:00.000Z",
    attemptId: "att-1",
    device: "mobile",
    updatedAt: "2026-03-11T10:05:00.000Z",
  });
  const restored = readSurveyClientDraft("draft-test", "q1|q2");
  assert.equal(restored?.answers.q1, "yes");
  assert.equal(restored?.sectionIndex, 1);
  assert.equal(restored?.device, "mobile");
  assert.equal(readSurveyClientDraft("draft-test", "q1|q2|q3"), null);
  clearSurveyClientDraft("draft-test");
});
