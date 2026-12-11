import test from "node:test";
import assert from "node:assert/strict";
import { computeAbandonmentStats } from "../../lib/survey/attempt-stats";
import {
  ABANDON_AFTER_MS,
  completeSurveyAttempt,
  getAttemptStatus,
  listSurveyAttempts,
  resetAttemptsForTests,
  startSurveyAttempt,
  touchSurveyAttempt,
} from "../../lib/survey/attempts";

process.env.SURVEY_ATTEMPTS_PERSIST = "0";

const QUESTIONS = ["q1", "q2", "q3", "q4"];
const T0 = new Date("2026-12-06T10:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

test("attempt is in progress, then abandoned after inactivity", () => {
  resetAttemptsForTests();
  const attempt = startSurveyAttempt({
    surveyId: "s",
    mode: "all",
    pilot: false,
    now: T0,
  });
  assert.equal(getAttemptStatus(attempt, T0.getTime() + 60_000), "in_progress");
  assert.equal(
    getAttemptStatus(attempt, T0.getTime() + ABANDON_AFTER_MS),
    "abandoned",
  );
});

test("touch keeps furthest question and refreshes activity", () => {
  resetAttemptsForTests();
  const attempt = startSurveyAttempt({ surveyId: "s", mode: "single", pilot: false, now: T0 });
  touchSurveyAttempt({
    surveyId: "s",
    attemptId: attempt.id,
    questionIds: QUESTIONS,
    lastQuestionId: "q3",
    now: at(1000),
  });
  // Going back must not lower the furthest question reached.
  const after = touchSurveyAttempt({
    surveyId: "s",
    attemptId: attempt.id,
    questionIds: QUESTIONS,
    lastQuestionId: "q1",
    now: at(2000),
  });
  assert.equal(after?.lastQuestionId, "q3");
  assert.equal(after?.lastActivityAt, at(2000).toISOString());

  // Unknown question ids are ignored.
  const ignored = touchSurveyAttempt({
    surveyId: "s",
    attemptId: attempt.id,
    questionIds: QUESTIONS,
    lastQuestionId: "nope",
    now: at(3000),
  });
  assert.equal(ignored?.lastQuestionId, "q3");
});

test("touch and complete are scoped to the survey and attempt", () => {
  resetAttemptsForTests();
  const attempt = startSurveyAttempt({ surveyId: "s", mode: "all", pilot: false, now: T0 });
  assert.equal(
    touchSurveyAttempt({ surveyId: "other", attemptId: attempt.id, questionIds: QUESTIONS }),
    null,
  );
  assert.equal(
    completeSurveyAttempt({ surveyId: "s", attemptId: "missing", responseId: "r" }),
    null,
  );
});

test("completed attempts are final", () => {
  resetAttemptsForTests();
  const attempt = startSurveyAttempt({ surveyId: "s", mode: "all", pilot: false, now: T0 });
  completeSurveyAttempt({
    surveyId: "s",
    attemptId: attempt.id,
    responseId: "resp-1",
    now: at(5000),
  });
  touchSurveyAttempt({
    surveyId: "s",
    attemptId: attempt.id,
    questionIds: QUESTIONS,
    lastQuestionId: "q4",
    now: at(6000),
  });
  const [stored] = listSurveyAttempts("s");
  assert.equal(stored?.responseId, "resp-1");
  assert.equal(stored?.lastQuestionId, undefined);
  assert.equal(getAttemptStatus(stored!, T0.getTime() + 10 * ABANDON_AFTER_MS), "completed");
});

test("computeAbandonmentStats separates live from pilot and tallies drop-off", () => {
  resetAttemptsForTests();
  const now = T0.getTime() + 2 * ABANDON_AFTER_MS;

  const done = startSurveyAttempt({ surveyId: "s", mode: "all", pilot: false, now: T0 });
  completeSurveyAttempt({ surveyId: "s", attemptId: done.id, responseId: "r1", now: at(1000) });

  const droppedAtQ2 = startSurveyAttempt({ surveyId: "s", mode: "all", pilot: false, now: T0 });
  touchSurveyAttempt({
    surveyId: "s",
    attemptId: droppedAtQ2.id,
    questionIds: QUESTIONS,
    lastQuestionId: "q2",
    now: at(1000),
  });
  startSurveyAttempt({ surveyId: "s", mode: "all", pilot: false, now: T0 }); // left at start
  startSurveyAttempt({
    surveyId: "s",
    mode: "all",
    pilot: false,
    now: new Date(now - 60_000),
  }); // still in progress
  startSurveyAttempt({
    surveyId: "s",
    mode: "all",
    pilot: true,
    pilotInviteId: "inv-1",
    pilotInviteEmail: "pilot@example.org",
    now: T0,
  }); // invited pilot, abandoned
  startSurveyAttempt({ surveyId: "s", mode: "all", pilot: true, now: T0 }); // open-link self-test

  const attempts = listSurveyAttempts("s");
  const live = computeAbandonmentStats(attempts, {
    pilot: false,
    now,
    questionOrder: QUESTIONS,
    invitedOnly: false,
  });
  assert.equal(live.started, 4);
  assert.equal(live.completed, 1);
  assert.equal(live.abandoned, 2);
  assert.equal(live.inProgress, 1);
  assert.equal(live.completionRate, 1 / 3);
  assert.equal(live.abandonmentRate, 2 / 3);
  assert.equal(live.mobile + live.desktop + live.unknownDevice, live.started);
  assert.deepEqual(live.dropOff, [
    { questionId: null, count: 1 },
    { questionId: "q2", count: 1 },
  ]);

  const invitedPilot = computeAbandonmentStats(attempts, {
    pilot: true,
    now,
    invitedOnly: true,
  });
  assert.equal(invitedPilot.started, 1);
  assert.equal(invitedPilot.abandoned, 1);

  const allPilot = computeAbandonmentStats(attempts, {
    pilot: true,
    now,
    invitedOnly: false,
  });
  assert.equal(allPilot.started, 2);
});

test("rates are null until an attempt has finished", () => {
  resetAttemptsForTests();
  startSurveyAttempt({ surveyId: "s", mode: "all", pilot: false, now: T0 });
  const stats = computeAbandonmentStats(listSurveyAttempts("s"), {
    pilot: false,
    now: T0.getTime() + 1000,
  });
  assert.equal(stats.completionRate, null);
  assert.equal(stats.abandonmentRate, null);
  assert.equal(stats.inProgress, 1);
});
