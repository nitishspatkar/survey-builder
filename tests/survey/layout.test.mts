import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLayoutToQuestions,
  deriveLayout,
  moveLayoutItem,
  normalizeSurveyLayout,
} from "../../lib/survey/layout";
import type { SurveyQuestion, SurveyRecord } from "../../lib/survey/catalog";

const q = (id: string, sectionId?: string): SurveyQuestion => ({
  id,
  type: "short_text",
  prompt: id,
  required: false,
  sectionId,
});

test("deriveLayout inserts section markers before grouped questions", () => {
  const layout = deriveLayout(
    [q("q1", "s1"), q("q2", "s1"), q("q3")],
    [
      { id: "s1", title: "Intro" },
      { id: "s2", title: "Empty" },
    ],
  );
  assert.deepEqual(layout, [
    { type: "section", id: "s1" },
    { type: "question", id: "q1" },
    { type: "question", id: "q2" },
    { type: "question", id: "q3" },
    { type: "section", id: "s2" },
  ]);
});

test("applyLayoutToQuestions assigns sectionId from preceding section", () => {
  const questions = applyLayoutToQuestions(
    [q("q1"), q("q2"), q("q3")],
    [
      { type: "section", id: "s1" },
      { type: "question", id: "q1" },
      { type: "question", id: "q2" },
      { type: "section", id: "s2" },
      { type: "question", id: "q3" },
    ],
  );
  assert.equal(questions[0].sectionId, "s1");
  assert.equal(questions[1].sectionId, "s1");
  assert.equal(questions[2].sectionId, "s2");
});

test("moveLayoutItem reorders questions into a section", () => {
  const moved = moveLayoutItem(
    [
      { type: "section", id: "s1" },
      { type: "question", id: "q1" },
      { type: "question", id: "q2" },
    ],
    2,
    1,
  );
  assert.deepEqual(moved, [
    { type: "section", id: "s1" },
    { type: "question", id: "q2" },
    { type: "question", id: "q1" },
  ]);
});

test("moveLayoutItem treats drop on self or next slot as no-op", () => {
  const layout = [
    { type: "question" as const, id: "q1" },
    { type: "question" as const, id: "q2" },
    { type: "question" as const, id: "q3" },
  ];
  assert.equal(moveLayoutItem(layout, 1, 1), layout);
  assert.equal(moveLayoutItem(layout, 1, 2), layout);
});

test("moveLayoutItem can move an item to the end", () => {
  const moved = moveLayoutItem(
    [
      { type: "question", id: "q1" },
      { type: "question", id: "q2" },
      { type: "question", id: "q3" },
    ],
    0,
    3,
  );
  assert.deepEqual(moved, [
    { type: "question", id: "q2" },
    { type: "question", id: "q3" },
    { type: "question", id: "q1" },
  ]);
});

test("normalizeSurveyLayout recovers missing questions", () => {
  const survey = {
    id: "x",
    title: "t",
    description: "",
    status: "draft",
    supportedModes: ["all"],
    questions: [q("q1"), q("q2")],
    branching: [],
    sections: [{ id: "s1", title: "A" }],
    layout: [{ type: "section", id: "s1" }, { type: "question", id: "q1" }],
  } as SurveyRecord;
  const layout = normalizeSurveyLayout(survey);
  assert.ok(layout.some((item) => item.type === "question" && item.id === "q2"));
});
