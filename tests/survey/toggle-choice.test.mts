import test from "node:test";
import assert from "node:assert/strict";
import {
  isToggleSingleChoice,
  looksLikeBinaryYesNo,
  resolveToggleOptions,
} from "../../lib/survey/toggle-choice";
import { createToggleQuestion } from "../../lib/survey/survey-draft";
import { parseInstrumentText } from "../../lib/survey/import/parse-instrument-text";

test("resolveToggleOptions maps Yes/No regardless of order", () => {
  assert.deepEqual(resolveToggleOptions(["Yes", "No"]), {
    on: "Yes",
    off: "No",
  });
  assert.deepEqual(resolveToggleOptions(["No", "Yes"]), {
    on: "Yes",
    off: "No",
  });
});

test("looksLikeBinaryYesNo rejects multi-option lists", () => {
  assert.equal(looksLikeBinaryYesNo(["Yes", "No", "Maybe"]), false);
  assert.equal(looksLikeBinaryYesNo(["Yes", "No"]), true);
});

test("createToggleQuestion is a toggle single choice", () => {
  const question = createToggleQuestion("q9");
  assert.equal(isToggleSingleChoice(question), true);
});

test("parseInstrumentText marks Yes/No gates as toggles", () => {
  const parsed = parseInstrumentText(`
Title: Toggle Import

Section 1: Follow-up
Would you be willing to participate in a follow-up?* (single-select)
Yes → go to Section 2
No → end

Section 2: Contact Email
Kindly leave your email address *:
`);

  const gate = parsed.questions.find((question) =>
    /willing to participate/i.test(question.prompt),
  );
  assert.ok(gate);
  assert.equal(gate?.type, "single_choice");
  if (gate?.type === "single_choice") {
    assert.equal(gate.display, "toggle");
  }
});
