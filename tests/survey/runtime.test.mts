import test from "node:test";
import assert from "node:assert/strict";
import {
  getSurveyRecordById,
  resetSurveyCatalogStoreForTests,
} from "../../lib/survey/catalog-store";
import {
  computeVisibleQuestionIds,
  surveyEndedByBranching,
  validateSurveyAnswers,
} from "../../lib/survey/runtime";

test("computeVisibleQuestionIds follows branching paths", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  // After q1, path jumps to q4 but stops there until q4 (also branched) is answered.
  const studentPath = computeVisibleQuestionIds(survey, {
    q1_role: "Student",
  });
  assert.deepEqual(studentPath, ["q1_role", "q4_confidence"]);

  const studentAfterQ4 = computeVisibleQuestionIds(survey, {
    q1_role: "Student",
    q4_confidence: 3,
  });
  assert.deepEqual(studentAfterQ4, [
    "q1_role",
    "q4_confidence",
    "q5_feedback",
    "q6_priorities",
    "q7_feature_matrix",
  ]);

  // Researcher arm includes unbranched q2/q3, then stops at unanswered q4.
  const researcherPath = computeVisibleQuestionIds(survey, {
    q1_role: "Researcher",
  });
  assert.deepEqual(researcherPath, [
    "q1_role",
    "q2_experience_years",
    "q3_tools",
    "q4_confidence",
  ]);
});

test("computeVisibleQuestionIds stops at unanswered branching gates", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  // q1_role has role-based jumps — do not reveal later questions until answered.
  assert.deepEqual(computeVisibleQuestionIds(survey, {}), ["q1_role"]);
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

test("validateSurveyAnswers also skips invisible arms in single mode", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  const result = validateSurveyAnswers(
    survey,
    {
      q1_role: "Student",
      q4_confidence: 3,
    },
    "single",
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, {});
});

test("validateSurveyAnswers enforces email format on short_text", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const withEmail = {
    ...survey,
    questions: survey.questions.map((question) =>
      question.id === "q5_feedback"
        ? {
            ...question,
            type: "short_text" as const,
            required: true,
            textFormat: "email" as const,
          }
        : question,
    ),
  };

  const bad = validateSurveyAnswers(
    withEmail,
    {
      q1_role: "Student",
      q4_confidence: 3,
      q5_feedback: "not-an-email",
    },
    "all",
  );
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.q5_feedback);

  const good = validateSurveyAnswers(
    withEmail,
    {
      q1_role: "Student",
      q4_confidence: 3,
      q5_feedback: "person@example.org",
    },
    "all",
  );
  assert.equal(good.ok, true);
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

test("surveyEndedByBranching is true only when logic ends before the last question", () => {
  resetSurveyCatalogStoreForTests();
  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);

  assert.equal(surveyEndedByBranching(survey, { q1_role: "Student" }), false);
  assert.equal(
    surveyEndedByBranching(survey, {
      q1_role: "Student",
      q4_confidence: 1,
    }),
    true,
  );
  assert.equal(
    surveyEndedByBranching(survey, {
      q1_role: "Student",
      q4_confidence: 4,
      q5_feedback: "Useful",
    }),
    false,
  );
});
