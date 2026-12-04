import test from "node:test";
import assert from "node:assert/strict";
import {
  looksLikeExclusiveNoneOption,
  sanitizeMultipleChoiceSelection,
  toggleMultipleChoiceOption,
} from "../../lib/survey/exclusive-choice";

const OPTIONS = [
  "Participating in a follow-up study",
  "Receiving a summary of the survey results",
  "Receiving tips or resources for understanding and working with software generated using AI",
  "None of the above",
];

test("looksLikeExclusiveNoneOption detects common none labels", () => {
  assert.equal(looksLikeExclusiveNoneOption("None of the above"), true);
  assert.equal(looksLikeExclusiveNoneOption("none of these"), true);
  assert.equal(looksLikeExclusiveNoneOption("Participating in a follow-up study"), false);
});

test("toggleMultipleChoiceOption clears interests when None is checked", () => {
  const next = toggleMultipleChoiceOption(
    [OPTIONS[0]!, OPTIONS[1]!],
    OPTIONS[3]!,
    true,
    OPTIONS,
  );
  assert.deepEqual(next, ["None of the above"]);
});

test("toggleMultipleChoiceOption clears None when an interest is checked", () => {
  const next = toggleMultipleChoiceOption(
    ["None of the above"],
    OPTIONS[0]!,
    true,
    OPTIONS,
  );
  assert.deepEqual(next, [OPTIONS[0]!]);
});

test("toggleMultipleChoiceOption allows multiple interests together", () => {
  const next = toggleMultipleChoiceOption(
    [OPTIONS[0]!],
    OPTIONS[2]!,
    true,
    OPTIONS,
  );
  assert.deepEqual(next, [OPTIONS[0]!, OPTIONS[2]!]);
});

test("sanitizeMultipleChoiceSelection drops exclusive+interest mixes", () => {
  const cleaned = sanitizeMultipleChoiceSelection(
    [OPTIONS[0]!, "None of the above"],
    OPTIONS,
  );
  assert.deepEqual(cleaned, [OPTIONS[0]!]);
});
