import test from "node:test";
import assert from "node:assert/strict";
import {
  getSurveyRecordById,
  resetSurveyCatalogStoreForTests,
  upsertSurveyRecord,
} from "../../lib/survey/catalog-store";
import {
  convertQuestionType,
  createEmptyQuestion,
  validateSurveyDraft,
} from "../../lib/survey/survey-draft";

test("validateSurveyDraft accepts seeded demo survey", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const result = validateSurveyDraft(survey);
  assert.equal(result.ok, true);
});

test("validateSurveyDraft rejects duplicate question ids", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const result = validateSurveyDraft({
    ...survey,
    questions: [
      ...survey.questions,
      createEmptyQuestion("short_text", survey.questions[0].id),
    ],
  });
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.message.includes("Duplicate question id")));
});

test("upsertSurveyRecord mutates catalog store", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  const updated = upsertSurveyRecord({
    ...survey,
    title: "Updated Pilot Survey",
  });
  assert.equal(updated.title, "Updated Pilot Survey");
  assert.equal(getSurveyRecordById("demo-survey")?.title, "Updated Pilot Survey");
});

test("createEmptyQuestion covers advanced types", () => {
  assert.equal(createEmptyQuestion("likert", "q_likert").type, "likert");
  assert.equal(createEmptyQuestion("ranking", "q_rank").type, "ranking");
  assert.equal(createEmptyQuestion("matrix", "q_matrix").type, "matrix");
  const fileQuestion = createEmptyQuestion("file_upload", "q_file");
  assert.equal(fileQuestion.type, "file_upload");
  if (fileQuestion.type === "file_upload") {
    assert.equal(fileQuestion.maxFiles, 3);
  }
});

test("convertQuestionType keeps prompt and compatible options", () => {
  const converted = convertQuestionType(
    {
      id: "q1",
      type: "single_choice",
      prompt: "How often?",
      description: "Be honest",
      required: true,
      sectionId: "s1",
      options: ["Daily", "Weekly", "Never"],
      allowOther: true,
    },
    "multiple_choice",
  );

  assert.equal(converted.type, "multiple_choice");
  assert.equal(converted.id, "q1");
  assert.equal(converted.prompt, "How often?");
  assert.equal(converted.description, "Be honest");
  assert.equal(converted.required, true);
  assert.equal(converted.sectionId, "s1");
  if (converted.type === "multiple_choice") {
    assert.deepEqual(converted.options, ["Daily", "Weekly", "Never"]);
    assert.equal(converted.allowOther, true);
  }
});
