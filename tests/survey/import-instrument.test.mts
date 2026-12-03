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

test("parseInstrumentText uses short sequential question ids", () => {
  const parsed = parseInstrumentText(`
Title: Id Check

Section 1: Main
How often do you use the tool?* (single-select)
Daily
Weekly

Briefly describe your workflow. (long-text)
`);
  assert.deepEqual(
    parsed.questions.map((question) => question.id),
    ["q1", "q2"],
  );
});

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
  const parsed = parseInstrumentText(text);
  const { survey, warnings } = createSurveyFromInstrumentText({ text });

  assert.equal(survey.status, "draft");
  assert.ok(survey.questions.length >= 20);
  assert.ok(survey.sections && survey.sections.length >= 1);
  // Forms-style empty intro/end + consecutive Yes/No gates are collapsed.
  assert.ok((survey.sections?.length ?? 0) < parsed.sections.length);
  assert.ok(
    survey.sections?.some((section) => /screening/i.test(section.title)),
  );
  assert.ok(
    warnings.some((warning) => /collapsed|merged/i.test(warning.message)),
  );
  assert.ok(/research project/i.test(survey.description));
});

test("createSurveyFromInstrumentText collapses Forms-style scaffolding", () => {
  resetSurveyCatalogStoreForTests();
  const { survey, warnings } = createSurveyFromInstrumentText({
    text: `
Title: Forms Collapse

Section 1: Introduction
Welcome to the study. Please answer honestly.

Section 2: Confirmation of consent
Do you consent to participate?* (single select)
Yes → continue to Section 3
No → continue to Section 5

Section 3: Are you the right kind of Participant?
Have you used an AI-assisted IDE in the last 12 months?* (single select)
Yes → continue to Section 4
No → continue to Section 5

Section 4: Main
How often do you ship?* (single select)
Weekly
Monthly

Section 5: Thanks
Thank you for your time.
`,
  });

  assert.equal(survey.questions.length, 3);
  assert.ok(survey.sections);
  assert.ok(survey.sections.length <= 3);
  const screening = survey.sections.find((section) =>
    /screening/i.test(section.title),
  );
  assert.ok(screening);
  assert.equal(screening?.reveal, "progressive");
  assert.ok(!survey.sections.some((section) => /introduction/i.test(section.title)));
  assert.ok(!survey.sections.some((section) => /thanks/i.test(section.title)));
  assert.ok(/welcome to the study/i.test(survey.description));

  const screeningQuestions = survey.questions.filter(
    (question) => question.sectionId === screening?.id,
  );
  assert.equal(screeningQuestions.length, 2);

  const noRule = survey.branching
    .flatMap((entry) => entry.rules)
    .find((rule) => rule.when.conditions[0]?.value === "No");
  assert.ok(noRule);
  assert.equal(noRule?.destination.kind, "end");
  assert.ok(warnings.some((warning) => /collapsed|merged/i.test(warning.message)));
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

test("parseInstrumentText recovers options and branching without bullets", () => {
  const parsed = parseInstrumentText(`
Title: Demo Import

Section 1: Screener
Do you consent to participate?* (single-select)
Yes → continue to Section 2
No → end

Section 2: Practices
How frequently do you deal with reviews?* (single select)
Never
Rarely (a few times per year)
Occasionally (monthly)
Regularly (weekly)

Which channels apply?* (select all that apply)
App store
Issue tracker
Other:

Section 3: Thanks
`);

  assert.equal(parsed.questions.length, 3);
  const consent = parsed.questions[0];
  assert.equal(consent?.type, "single_choice");
  assert.ok(!/continue to section/i.test(consent?.prompt ?? ""));
  if (consent?.type === "single_choice") {
    assert.deepEqual(consent.options, ["Yes", "No"]);
  }

  const frequency = parsed.questions[1];
  assert.equal(frequency?.type, "single_choice");
  if (frequency?.type === "single_choice") {
    assert.equal(frequency.options.length, 4);
    assert.ok(frequency.options.includes("Never"));
  }

  const channels = parsed.questions[2];
  assert.equal(channels?.type, "multiple_choice");
  if (channels?.type === "multiple_choice") {
    assert.equal(channels.allowOther, true);
    assert.ok(channels.options.includes("App store"));
  }

  const consentBranch = parsed.branching.find((item) => item.questionId === consent?.id);
  assert.ok(consentBranch);
  assert.ok(
    consentBranch?.rules.some(
      (rule) =>
        rule.when.conditions[0]?.value === "Yes" && rule.destination.kind === "section",
    ),
  );
  assert.ok(
    consentBranch?.rules.some(
      (rule) =>
        rule.when.conditions[0]?.value === "No" && rule.destination.kind === "end",
    ),
  );
});

test("createSurveyFromInstrumentText keeps repaired branching for empty end sections", () => {
  resetSurveyCatalogStoreForTests();
  const { survey } = createSurveyFromInstrumentText({
    text: `
Title: Branch Keep

Section 1: Gate
Do you consent?* (single select)
Yes → continue to Section 2
No → continue to Section 3

Section 2: Main
How are you?* (single select)
Fine
Okay

Section 3: End screen
Thank you.
`,
  });

  assert.ok(survey.branching.length >= 1);
  const gate = survey.questions.find((question) => /consent/i.test(question.prompt));
  const gateBranch = survey.branching.find((item) => item.questionId === gate?.id);
  assert.ok(gateBranch);
  assert.ok(
    gateBranch?.rules.some(
      (rule) =>
        rule.when.conditions[0]?.value === "No" && rule.destination.kind === "end",
    ),
  );
});
