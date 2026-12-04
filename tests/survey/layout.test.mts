import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLayoutToQuestions,
  dedupeSectionsById,
  deriveLayout,
  moveLayoutItem,
  moveLayoutSectionBlock,
  normalizeSurveyLayout,
  pruneSectionsToLayout,
  reconcileSurveyStructure,
  snapSectionDropIndex,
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

test("moveLayoutSectionBlock keeps section questions together when moved to top", () => {
  const layout = [
    { type: "section" as const, id: "s1" },
    { type: "question" as const, id: "q1" },
    { type: "question" as const, id: "q2" },
    { type: "section" as const, id: "s2" },
    { type: "question" as const, id: "q3" },
    { type: "question" as const, id: "q4" },
  ];
  const moved = moveLayoutSectionBlock(layout, 3, 0);
  assert.deepEqual(moved, [
    { type: "section", id: "s2" },
    { type: "question", id: "q3" },
    { type: "question", id: "q4" },
    { type: "section", id: "s1" },
    { type: "question", id: "q1" },
    { type: "question", id: "q2" },
  ]);
  const questions = applyLayoutToQuestions(
    [q("q1"), q("q2"), q("q3"), q("q4")],
    moved,
  );
  assert.equal(questions.find((item) => item.id === "q1")?.sectionId, "s1");
  assert.equal(questions.find((item) => item.id === "q3")?.sectionId, "s2");
});

test("moveLayoutSectionBlock does not steal questions when dropped under another header", () => {
  const layout = [
    { type: "section" as const, id: "s1" },
    { type: "question" as const, id: "q1" },
    { type: "question" as const, id: "q2" },
    { type: "section" as const, id: "s2" },
    { type: "question" as const, id: "q3" },
    { type: "section" as const, id: "s3" },
    { type: "question" as const, id: "q4" },
  ];
  // Raw drop between s1 and q1 would steal q1/q2; snap pushes to after s1's block.
  const target = snapSectionDropIndex(layout, 1);
  assert.equal(target, 3);
  const moved = moveLayoutSectionBlock(layout, 5, target);
  assert.deepEqual(moved, [
    { type: "section", id: "s1" },
    { type: "question", id: "q1" },
    { type: "question", id: "q2" },
    { type: "section", id: "s3" },
    { type: "question", id: "q4" },
    { type: "section", id: "s2" },
    { type: "question", id: "q3" },
  ]);
  const questions = applyLayoutToQuestions(
    [q("q1"), q("q2"), q("q3"), q("q4")],
    moved,
  );
  assert.equal(questions.find((item) => item.id === "q1")?.sectionId, "s1");
  assert.equal(questions.find((item) => item.id === "q2")?.sectionId, "s1");
  assert.equal(questions.find((item) => item.id === "q4")?.sectionId, "s3");
});

test("snapSectionDropIndex places mid-section drops after the whole block", () => {
  const layout = [
    { type: "section" as const, id: "s1" },
    { type: "question" as const, id: "q1" },
    { type: "question" as const, id: "q2" },
    { type: "section" as const, id: "s2" },
    { type: "question" as const, id: "q3" },
  ];
  assert.equal(snapSectionDropIndex(layout, 2), 3);
  assert.equal(snapSectionDropIndex(layout, 0), 0);
  assert.equal(snapSectionDropIndex(layout, 5), 5);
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

test("normalizeSurveyLayout does not re-append unused orphan sections", () => {
  const survey = {
    id: "x",
    title: "t",
    description: "",
    status: "draft",
    supportedModes: ["all"],
    questions: [q("q1", "s2")],
    branching: [],
    sections: [
      { id: "s1", title: "Imported content", description: "Intro" },
      { id: "s2", title: "Eligibility" },
    ],
    layout: [
      { type: "section", id: "s2" },
      { type: "question", id: "q1" },
    ],
  } as SurveyRecord;
  const layout = normalizeSurveyLayout(survey);
  assert.equal(
    layout.some((item) => item.type === "section" && item.id === "s1"),
    false,
  );
});

test("dedupeSectionsById prefers Eligibility over Imported content for same id", () => {
  const deduped = dedupeSectionsById([
    {
      id: "s1",
      title: "Imported content",
      description: "Survey Introduction\n\nDuplicate intro",
    },
    { id: "s1", title: "Eligibility Screening" },
    { id: "s2", title: "Background" },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0]?.id, "s1");
  assert.equal(deduped[0]?.title, "Eligibility Screening");
  assert.equal(deduped[1]?.title, "Background");
});

test("reconcileSurveyStructure drops orphan sections and syncs question sectionIds", () => {
  const survey = {
    id: "x",
    title: "t",
    description: "Survey intro",
    status: "draft",
    supportedModes: ["section"],
    questions: [q("q1", "s1"), q("q2", "s1")],
    branching: [],
    sections: [
      { id: "s1", title: "Imported content", description: "Old intro" },
      { id: "s2", title: "Eligibility Screening" },
    ],
    layout: [
      { type: "section", id: "s2" },
      { type: "question", id: "q1" },
      { type: "question", id: "q2" },
    ],
  } as SurveyRecord;

  const reconciled = reconcileSurveyStructure(survey);
  assert.deepEqual(
    reconciled.sections.map((section) => section.id),
    ["s2"],
  );
  assert.equal(reconciled.questions[0]?.sectionId, "s2");
  assert.equal(reconciled.questions[1]?.sectionId, "s2");
  assert.equal(
    pruneSectionsToLayout(survey.sections ?? [], reconciled.layout).length,
    1,
  );
});
