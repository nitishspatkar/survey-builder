import test from "node:test";
import assert from "node:assert/strict";
import {
  getSurveyRecordById,
  resetSurveyCatalogStoreForTests,
} from "../../lib/survey/catalog-store";
import { computeVisibleQuestionIds, validateSurveyAnswers } from "../../lib/survey/runtime";

test("computeVisibleQuestionIds follows branching paths", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  const studentPath = computeVisibleQuestionIds(survey, {
    q1_role: "Student",
  });
  assert.deepEqual(studentPath, [
    "q1_role",
    "q4_confidence",
    "q5_feedback",
    "q6_priorities",
    "q7_feature_matrix",
  ]);

  const researcherPath = computeVisibleQuestionIds(survey, {
    q1_role: "Researcher",
  });
  assert.deepEqual(researcherPath, [
    "q1_role",
    "q2_experience_years",
    "q3_tools",
    "q4_confidence",
    "q5_feedback",
    "q6_priorities",
    "q7_feature_matrix",
  ]);
});

test("validateSurveyAnswers validates only visible required questions in all mode", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  const result = validateSurveyAnswers(
    survey,
    {
      q1_role: "Student",
      q4_confidence: 3,
    },
    "all",
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, {});
});

test("validateSurveyAnswers fails when required visible question is invalid", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  const result = validateSurveyAnswers(
    survey,
    {
      q1_role: "Researcher",
      q2_experience_years: "abc",
      q4_confidence: 4,
    },
    "all",
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.q2_experience_years);
});

test("validateSurveyAnswers supports likert ranking and matrix answers", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  const ok = validateSurveyAnswers(
    survey,
    {
      q1_role: "Researcher",
      q2_experience_years: 4,
      q4_confidence: 5,
      q6_priorities: [
        "Branching rules",
        "Export formats",
        "Collaboration",
        "Mobile layout",
      ],
      q7_feature_matrix: {
        "Preview mode": "Very useful",
        "CSV export": "Somewhat useful",
        "Google Sheets sync": "Not useful",
      },
    },
    "all",
  );
  assert.equal(ok.ok, true);

  const badLikert = validateSurveyAnswers(
    survey,
    {
      q1_role: "Student",
      q4_confidence: 9,
    },
    "all",
  );
  assert.equal(badLikert.ok, false);
  assert.ok(badLikert.errors.q4_confidence);
});
