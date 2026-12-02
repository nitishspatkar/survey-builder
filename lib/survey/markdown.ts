export type MarkdownSelection = {
  start: number;
  end: number;
};

export type MarkdownEditResult = {
  value: string;
  selection: MarkdownSelection;
};

/** Wrap the current selection (or insert a placeholder) with Markdown markers. */
export function wrapMarkdownSelection(
  value: string,
  selection: MarkdownSelection,
  before: string,
  after: string,
  placeholder = "text",
): MarkdownEditResult {
  const start = Math.max(0, Math.min(selection.start, value.length));
  const end = Math.max(start, Math.min(selection.end, value.length));
  const selected = value.slice(start, end);
  const body = selected.length > 0 ? selected : placeholder;
  const next = value.slice(0, start) + before + body + after + value.slice(end);
  const selectStart = start + before.length;
  const selectEnd = selectStart + body.length;
  return {
    value: next,
    selection: { start: selectStart, end: selectEnd },
  };
}

/** Prefix each selected line (or the current line) with a list marker. */
export function prefixMarkdownLines(
  value: string,
  selection: MarkdownSelection,
  marker: "- " | "1. ",
): MarkdownEditResult {
  const start = Math.max(0, Math.min(selection.start, value.length));
  const end = Math.max(start, Math.min(selection.end, value.length));

  let lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  let lineEnd = value.indexOf("\n", end);
  if (lineEnd < 0) lineEnd = value.length;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.length === 0 ? [""] : block.split("\n");
  const rewritten = lines
    .map((line, index) => {
      const trimmed = line.replace(/^\s*(?:[-*]|\d+\.)\s+/, "");
      if (marker === "1. ") {
        return `${index + 1}. ${trimmed || "item"}`;
      }
      return `- ${trimmed || "item"}`;
    })
    .join("\n");

  const next = value.slice(0, lineStart) + rewritten + value.slice(lineEnd);
  return {
    value: next,
    selection: {
      start: lineStart,
      end: lineStart + rewritten.length,
    },
  };
}

export function insertMarkdownLink(
  value: string,
  selection: MarkdownSelection,
): MarkdownEditResult {
  const start = Math.max(0, Math.min(selection.start, value.length));
  const end = Math.max(start, Math.min(selection.end, value.length));
  const selected = value.slice(start, end);
  const label = selected.length > 0 ? selected : "link text";
  const before = `[${label}](`;
  const url = "https://";
  const after = ")";
  const next = value.slice(0, start) + before + url + after + value.slice(end);
  const urlStart = start + before.length;
  return {
    value: next,
    selection: { start: urlStart, end: urlStart + url.length },
  };
}
