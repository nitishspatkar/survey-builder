import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resetSurveyCatalogStoreForTests } from "../../lib/survey/catalog-store";
import { createSurveyFromInstrumentText } from "../../lib/survey/import/create-from-instrument";
import { parseInstrumentText } from "../../lib/survey/import/parse-instrument-text";

const fixturePath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/user-feedback-instrument.txt",
);

test("parseInstrumentText detects title, sections, and choice questions", () => {
  const text = readFileSync(fixturePath, "utf8");
  const parsed = parseInstrumentText(text);

  assert.match(parsed.title, /Integrating User Feedback/i);
  assert.ok(parsed.sections.length >= 10);
  assert.ok(parsed.questions.length >= 20);

  const frequency = parsed.questions.find((question) =>
    /how frequently do you personally deal with user reviews/i.test(question.prompt),
  );
  assert.ok(frequency);
  assert.equal(frequency?.type, "single_choice");
  assert.equal(frequency?.required, true);
  if (frequency?.type === "single_choice") {
    assert.ok(frequency.options.some((option) => /Rarely/i.test(option)));
  }

  const multi = parsed.questions.find((question) =>
    /how do user reviews or feedback typically reach you/i.test(question.prompt),
  );
  assert.ok(multi);
  assert.equal(multi?.type, "multiple_choice");
  if (multi?.type === "multiple_choice") {
    assert.equal(multi.allowOther, true);
  }

  const email = parsed.questions.find((question) => /email/i.test(question.prompt));
  assert.ok(email);
  assert.equal(email?.type, "short_text");

  assert.ok(parsed.branching.length >= 1);
  assert.ok(parsed.warnings.some((warning) => warning.severity === "info"));
});

test("createSurveyFromInstrumentText persists a draft survey", () => {
  resetSurveyCatalogStoreForTests();
  const text = readFileSync(fixturePath, "utf8");
  const { survey, warnings } = createSurveyFromInstrumentText({ text });

  assert.equal(survey.status, "draft");
  assert.ok(survey.questions.length >= 20);
  assert.ok(survey.sections && survey.sections.length >= 10);
  assert.ok(warnings.length >= 1);
});

test("parseInstrumentText handles a minimal pasted instrument", () => {
  const parsed = parseInstrumentText(`
Title: Mini Pilot

Section 1: Screener
• Do you consent?* (single select)
• Yes → continue to Section 2
• No → end

Section 2: Main
Intro text for the main block.
• How useful is this?* (Likert)
• 1 — Not useful
• 2 — Slightly useful
• 3 — Moderately useful
• 4 — Useful
• 5 — Extremely useful

• Tell us more (open text)
`);

  assert.equal(parsed.title, "Mini Pilot");
  assert.equal(parsed.questions.length, 3);
  assert.equal(parsed.questions[0]?.type, "single_choice");
  assert.equal(parsed.questions[1]?.type, "likert");
  assert.equal(parsed.questions[2]?.type, "long_text");
  assert.ok(parsed.branching.some((item) => item.questionId === parsed.questions[0]?.id));
});
