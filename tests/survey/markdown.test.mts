import test from "node:test";
import assert from "node:assert/strict";
import {
  insertMarkdownLink,
  prefixMarkdownLines,
  wrapMarkdownSelection,
} from "../../lib/survey/markdown";

test("wrapMarkdownSelection wraps selected text", () => {
  const result = wrapMarkdownSelection("hello world", { start: 6, end: 11 }, "**", "**");
  assert.equal(result.value, "hello **world**");
  assert.deepEqual(result.selection, { start: 8, end: 13 });
});

test("wrapMarkdownSelection inserts placeholder when empty", () => {
  const result = wrapMarkdownSelection("ab", { start: 1, end: 1 }, "*", "*", "italic text");
  assert.equal(result.value, "a*italic text*b");
  assert.deepEqual(result.selection, { start: 2, end: 13 });
});

test("prefixMarkdownLines turns block into bullet list", () => {
  const result = prefixMarkdownLines("one\ntwo\nthree", { start: 0, end: 11 }, "- ");
  assert.equal(result.value, "- one\n- two\n- three");
});

test("prefixMarkdownLines creates numbered list", () => {
  const result = prefixMarkdownLines("alpha\nbeta", { start: 0, end: 10 }, "1. ");
  assert.equal(result.value, "1. alpha\n2. beta");
});

test("insertMarkdownLink selects the URL for editing", () => {
  const result = insertMarkdownLink("See docs here please", { start: 4, end: 8 });
  assert.equal(result.value, "See [docs](https://) here please");
  assert.equal(result.value.slice(result.selection.start, result.selection.end), "https://");
});
