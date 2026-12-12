import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  getSurveyRecordById,
  resetSurveyCatalogStoreForTests,
} from "../../lib/survey/catalog-store";
import {
  createSurveyResponse,
  getSurveyResponseById,
  getSurveyResponseCount,
  listSurveyResponses,
} from "../../lib/survey/responses";
import { buildCsvExport, buildXlsxExportBuffer } from "../../lib/survey/export";
import { resetResponseStorageProviderCache } from "../../lib/survey/storage";

test("response store creates and lists responses", async () => {
  process.env.RESPONSE_STORAGE_PROVIDER = "memory";
  resetResponseStorageProviderCache();
  resetSurveyCatalogStoreForTests();

  const surveyId = "demo-survey";
  const created = await createSurveyResponse({
    surveyId,
    mode: "all",
    answers: {
      q1_role: "Researcher",
      q2_experience_years: 5,
      q4_confidence: 4,
    },
  });

  assert.ok(created.id);
  assert.equal(created.surveyId, surveyId);
  assert.equal(created.pilot, false);
  assert.equal((await getSurveyResponseCount(surveyId)) >= 1, true);

  const listed = await listSurveyResponses(surveyId);
  assert.ok(listed.some((item) => item.id === created.id));
  assert.ok(await getSurveyResponseById(surveyId, created.id));

  const pilot = await createSurveyResponse({
    surveyId,
    mode: "single",
    pilot: true,
    answers: {
      q1_role: "Student",
      q4_confidence: 3,
    },
  });
  assert.equal(pilot.pilot, true);
});

test("CSV export includes stable metadata and question columns", async () => {
  process.env.RESPONSE_STORAGE_PROVIDER = "memory";
  resetResponseStorageProviderCache();

  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const responses = await listSurveyResponses("demo-survey");
  const csv = buildCsvExport(survey, responses);
  assert.ok(csv.includes("response_id"));
  assert.ok(csv.includes("survey_id"));
  assert.ok(csv.includes("Pilot"));
  assert.ok(csv.includes("q1_role"));
  assert.ok(csv.includes("What best describes your role?"));
});

test("CSV export can filter to pilot or live runs", async () => {
  process.env.RESPONSE_STORAGE_PROVIDER = "memory";
  resetResponseStorageProviderCache();
  resetSurveyCatalogStoreForTests();

  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const live = await createSurveyResponse({
    surveyId: "demo-survey",
    mode: "all",
    answers: { q1_role: "Researcher" },
  });
  const pilot = await createSurveyResponse({
    surveyId: "demo-survey",
    mode: "all",
    pilot: true,
    answers: { q1_role: "Student" },
  });
  const staff = await createSurveyResponse({
    surveyId: "demo-survey",
    mode: "all",
    staffTest: true,
    answers: { q1_role: "Staff" },
  });
  const responses = await listSurveyResponses("demo-survey");
  const liveCsv = buildCsvExport(survey, responses, { run: "live" });
  const pilotCsv = buildCsvExport(survey, responses, { run: "pilot" });
  assert.ok(liveCsv.includes(live.id));
  assert.equal(liveCsv.includes(pilot.id), false);
  assert.equal(liveCsv.includes(staff.id), false);
  assert.ok(pilotCsv.includes(pilot.id));
  assert.equal(pilotCsv.includes(live.id), false);
  assert.equal(pilotCsv.includes(staff.id), false);
});

test("CSV export can download one identified response", async () => {
  process.env.RESPONSE_STORAGE_PROVIDER = "memory";
  resetResponseStorageProviderCache();
  resetSurveyCatalogStoreForTests();

  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const first = await createSurveyResponse({
    surveyId: "demo-survey",
    mode: "all",
    answers: { q1_role: "Researcher" },
  });
  const second = await createSurveyResponse({
    surveyId: "demo-survey",
    mode: "all",
    answers: { q1_role: "Student" },
  });
  const responses = await listSurveyResponses("demo-survey");
  const csv = buildCsvExport(survey, responses, { responseId: first.id });
  assert.ok(csv.includes(first.id));
  assert.equal(csv.includes(second.id), false);
});

test("XLSX export buffer produces readable workbook", async () => {
  process.env.RESPONSE_STORAGE_PROVIDER = "memory";
  resetResponseStorageProviderCache();

  const survey = getSurveyRecordById("demo-survey");
  assert.ok(survey);
  const responses = await listSurveyResponses("demo-survey");
  const buffer = buildXlsxExportBuffer(survey, responses);
  assert.ok(buffer.byteLength > 0);

  const workbook = XLSX.read(buffer, { type: "buffer" });
  assert.ok(workbook.SheetNames.includes("responses"));
});
