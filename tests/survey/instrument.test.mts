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
        contacts: [{ name: "Ada Lovelace", email: "ada@example.org" }],
      },
    },
    new Date("2026-12-12T08:00:00.000Z"),
  );
  const text = document.blocks.map((block) => ("text" in block ? block.text : "")).join("\n");
  assert.match(document.filename, /instrument\.pdf$/);
  assert.equal(instrumentFilename(DEMO_SURVEY), "research-methods-pilot-survey-instrument.pdf");
  assert.match(text, /Research Methods Pilot Survey/);
  assert.match(text, /2026-12-12/);
  assert.match(text, /q1_role/);
  assert.match(text, /What best describes your role/);
  assert.match(text, /Required/);
  assert.match(text, /Student/);
  assert.match(text, /If q1_role is “Student”, go to q4_confidence/);
  assert.match(text, /Saved researcher privacy text/);
  assert.match(text, /Ada Lovelace · ada@example.org/);
  assert.match(text, /Drafts are kept for up to 90 days/);
});

test("instrument PDF starts with a PDF header", async () => {
  const pdf = await buildInstrumentPdf(DEMO_SURVEY, new Date("2026-12-12T08:00:00.000Z"));
  const header = Buffer.from(pdf.subarray(0, 5)).toString("utf8");
  assert.equal(header, "%PDF-");
  assert.ok(pdf.byteLength > 500);
});
