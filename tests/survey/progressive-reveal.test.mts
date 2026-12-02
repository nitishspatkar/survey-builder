import test from "node:test";
import assert from "node:assert/strict";
import {
  applyProgressiveReveal,
  resolveSectionRevealMode,
} from "../../lib/survey/progressive-reveal";
import type { SurveyQuestion } from "../../lib/survey/catalog";

const questions: SurveyQuestion[] = [
  {
    id: "q1",
    type: "single_choice",
    prompt: "Consent?",
    required: true,
    options: ["Yes", "No"],
    sectionId: "s1",
  },
  {
    id: "q2",
    type: "single_choice",
    prompt: "AI tools?",
    required: true,
    options: ["Yes", "No"],
    sectionId: "s1",
  },
  {
    id: "q3",
    type: "single_choice",
    prompt: "Reviews?",
    required: true,
    options: ["Yes", "No"],
    sectionId: "s1",
  },
];

test("applyProgressiveReveal shows only the first unanswered question", () => {
  assert.deepEqual(
    applyProgressiveReveal(questions, {}, true).map((question) => question.id),
    ["q1"],
  );
  assert.deepEqual(
    applyProgressiveReveal(questions, { q1: "Yes" }, true).map(
      (question) => question.id,
    ),
    ["q1", "q2"],
  );
  assert.deepEqual(
    applyProgressiveReveal(questions, { q1: "Yes", q2: "Yes" }, true).map(
      (question) => question.id,
    ),
    ["q1", "q2", "q3"],
  );
});

test("applyProgressiveReveal is a no-op when disabled", () => {
  assert.equal(applyProgressiveReveal(questions, {}, false).length, 3);
});

test("resolveSectionRevealMode honors section override and survey default", () => {
  assert.equal(
    resolveSectionRevealMode({ id: "s1", title: "A", reveal: "all" }, {
      progressiveWithinSection: true,
    }),
    "all",
  );
  assert.equal(
    resolveSectionRevealMode({ id: "s1", title: "A", reveal: "inherit" }, {
      progressiveWithinSection: true,
    }),
    "progressive",
  );
  assert.equal(
    resolveSectionRevealMode({ id: "s1", title: "A" }, {
      progressiveWithinSection: false,
    }),
    "all",
  );
});
