import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_SURVEY } from "../../lib/survey/demo-survey";
import {
  buildInstrumentDocument,
  instrumentFilename,
  plainInstrumentText,
} from "../../lib/survey/instrument";
import { buildInstrumentPdf } from "../../lib/survey/instrument-pdf";

test("plainInstrumentText keeps readable wording from markdown", () => {
  assert.equal(
    plainInstrumentText("**Software:** any [tool](https://example.org)."),
    "Software: any tool (https://example.org).",
  );
});

test("instrument document includes saved questions, branching, and privacy text", () => {
  const document = buildInstrumentDocument(
    {
      ...DEMO_SURVEY,
      settings: {
        ...DEMO_SURVEY.settings!,
        privacy: "Saved researcher privacy text.",
        estimatedDuration: "Approximately 15 minutes",
        contacts: [{ name: "Ada Lovelace", email: "ada@example.org" }],
      },
    },
    new Date("2026-12-12T08:00:00.000Z"),
  );
  const text = document.blocks
    .map((block) => {
      if ("text" in block) {
        return block.text;
      }
      if (block.kind === "logic") {
        return block.lines.join("\n");
      }
      if (block.kind === "likert") {
        return `${block.min}-${block.max} ${block.minLabel ?? ""} ${block.maxLabel ?? ""}`;
      }
      if (block.kind === "matrix") {
        return [...block.rows, ...block.columns].join(" ");
      }
      return "";
    })
    .join("\n");
  assert.match(document.filename, /instrument\.pdf$/);
  assert.equal(instrumentFilename(DEMO_SURVEY), "research-methods-pilot-survey-instrument.pdf");
  assert.match(text, /Research Methods Pilot Survey/);
  assert.equal(text.includes("Gitter Survey Builder"), false);
  assert.equal(text.includes("earlier uploaded document"), false);
  assert.equal(text.includes("Participants choose one option"), false);
  assert.match(text, /q1_role/);
  assert.match(text, /What best describes your role/);
  assert.match(text, /Required/);
  assert.match(text, /Student/);
  assert.match(text, /If q1_role is “Student”, go to q4_confidence/);
  assert.match(text, /Saved researcher privacy text/);
  assert.match(text, /Ada Lovelace · ada@example.org/);
  assert.match(text, /Time required: Approximately 15 minutes/);
  assert.match(text, /Drafts are kept for up to 90 days/);
  assert.equal(
    document.blocks.some(
      (block) => block.kind === "choice" && block.marker === "circle" && block.text === "Student",
    ),
    true,
  );
  assert.equal(
    document.blocks.some(
      (block) =>
        block.kind === "choice" && block.marker === "square" && block.text === "Google Forms",
    ),
    true,
  );
  assert.equal(
    document.blocks.some((block) => block.kind === "likert" && block.min === 1 && block.max === 5),
    true,
  );
  assert.equal(
    document.blocks.some(
      (block) => block.kind === "matrix" && block.rows.includes("Preview mode"),
    ),
    true,
  );
  assert.equal(
    document.blocks.some(
      (block) =>
        block.kind === "logic" &&
        block.lines.some((line) => line.includes("go to q4_confidence")),
    ),
    true,
  );
});

test("instrument document marks section introductions separately", () => {
  const document = buildInstrumentDocument({
    ...DEMO_SURVEY,
    sections: [
      {
        id: "start",
        title: "Start",
        description: "Read this before answering.",
      },
    ],
    layout: [
      { type: "section", id: "start" },
      ...DEMO_SURVEY.questions.map((question) => ({
        type: "question" as const,
        id: question.id,
      })),
    ],
  });
  assert.equal(
    document.blocks.some(
      (block) =>
        block.kind === "sectionIntro" && block.text === "Read this before answering.",
    ),
    true,
  );
});

test("instrument PDF starts with a PDF header", async () => {
  const pdf = await buildInstrumentPdf(DEMO_SURVEY, new Date("2026-12-12T08:00:00.000Z"));
  const header = Buffer.from(pdf.subarray(0, 5)).toString("utf8");
  assert.equal(header, "%PDF-");
  assert.ok(pdf.byteLength > 500);
});
