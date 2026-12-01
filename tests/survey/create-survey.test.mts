import test from "node:test";
import assert from "node:assert/strict";
import {
  getSurveyRecordById,
  resetSurveyCatalogStoreForTests,
} from "../../lib/survey/catalog-store";
import {
  allocateSurveyId,
  createSurveyRecord,
  slugifySurveyId,
} from "../../lib/survey/create-survey";

test("slugifySurveyId normalizes titles", () => {
  assert.equal(slugifySurveyId(" Campus Wellbeing Pilot! "), "campus-wellbeing-pilot");
});

test("createSurveyRecord creates empty draft survey", () => {
  resetSurveyCatalogStoreForTests();
  const created = createSurveyRecord({
    title: "New Methods Pilot",
    description: "Fresh draft",
  });
  assert.equal(created.id, "new-methods-pilot");
  assert.equal(created.status, "draft");
  assert.equal(created.questions.length, 0);
  assert.deepEqual(created.layout, []);
  assert.equal(getSurveyRecordById(created.id)?.title, "New Methods Pilot");
});

test("allocateSurveyId avoids collisions", () => {
  resetSurveyCatalogStoreForTests();
  // Seeded catalog already owns "demo-survey".
  assert.equal(allocateSurveyId("demo-survey"), "demo-survey-2");
  createSurveyRecord({ title: "Another Demo", id: "demo-survey" });
  assert.equal(allocateSurveyId("demo-survey"), "demo-survey-3");
});
