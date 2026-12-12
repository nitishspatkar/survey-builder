import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { SurveyRecord } from "./catalog";
import { buildInstrumentDocument, type InstrumentBlock } from "./instrument";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 50;
const MARGIN_TOP = 52;
const MARGIN_BOTTOM = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

function pdfText(value: string): string {
  return value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[•●▪◦]/g, "-")
    .replace(/[→⟶➔]/g, " to ")
    .replace(/[←⟵]/g, " from ")
    .replace(/\u00a0/g, " ")
    .replace(/[^\t\n\r\x20-\x7e\xa0-\xff]/g, "?");
}

function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const paragraphs = pdfText(text).split("\n");
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        current = next;
        continue;
      }
      if (current) {
        lines.push(current);
      }
      if (font.widthOfTextAtSize(word, size) <= width) {
        current = word;
        continue;
      }
      let chunk = "";
      for (const char of word) {
        const candidate = `${chunk}${char}`;
        if (font.widthOfTextAtSize(candidate, size) <= width) {
          chunk = candidate;
        } else {
          if (chunk) {
            lines.push(chunk);
          }
          chunk = char;
        }
      }
      current = chunk;
    }
    if (current) {
      lines.push(current);
    }
  }
  return lines;
}

type Writer = {
  pdf: PDFDocument;
  page: PDFPage;
  y: number;
  regular: PDFFont;
  bold: PDFFont;
};

function addPage(writer: Writer): void {
  writer.page = writer.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  writer.y = PAGE_HEIGHT - MARGIN_TOP;
}

function ensureSpace(writer: Writer, height: number): void {
  if (writer.y - height < MARGIN_BOTTOM) {
    addPage(writer);
  }
}

function drawLines(
  writer: Writer,
  lines: string[],
  options: { font: PDFFont; size: number; color: ReturnType<typeof rgb>; indent?: number; gap?: number },
): void {
  const indent = options.indent ?? 0;
  const lineHeight = options.size + 3;
  for (const line of lines) {
    ensureSpace(writer, lineHeight);
    writer.page.drawText(line, {
      x: MARGIN_X + indent,
      y: writer.y - options.size,
      size: options.size,
      font: options.font,
      color: options.color,
    });
    writer.y -= lineHeight;
  }
  writer.y -= options.gap ?? 0;
}

function drawBlock(writer: Writer, block: InstrumentBlock): void {
  if (block.kind === "spacer") {
    writer.y -= 6;
    return;
  }
  if (block.kind === "heading") {
    writer.y -= 8;
    drawLines(writer, wrapText(block.text, writer.bold, 13, CONTENT_WIDTH), {
      font: writer.bold,
      size: 13,
      color: rgb(0.07, 0.1, 0.16),
      gap: 4,
    });
    return;
  }
  if (block.kind === "subheading") {
    writer.y -= 10;
    drawLines(writer, wrapText(block.text, writer.bold, 12, CONTENT_WIDTH), {
      font: writer.bold,
      size: 12,
      color: rgb(0.12, 0.27, 0.62),
      gap: 4,
    });
    return;
  }
  if (block.kind === "meta") {
    drawLines(writer, wrapText(block.text, writer.regular, 9, CONTENT_WIDTH), {
      font: writer.regular,
      size: 9,
      color: rgb(0.35, 0.4, 0.48),
      gap: 3,
    });
    return;
  }
  if (block.kind === "bullet") {
    const lines = wrapText(block.text, writer.regular, 10.5, CONTENT_WIDTH - 14);
    drawLines(writer, lines.map((line, index) => (index === 0 ? `• ${line}` : `  ${line}`)), {
      font: writer.regular,
      size: 10.5,
      color: rgb(0.1, 0.13, 0.18),
      indent: 8,
      gap: 1,
    });
    return;
  }
  drawLines(writer, wrapText(block.text, writer.regular, 10.5, CONTENT_WIDTH), {
    font: writer.regular,
    size: 10.5,
    color: rgb(0.1, 0.13, 0.18),
    gap: 6,
  });
}

export async function buildInstrumentPdf(
  survey: SurveyRecord,
  generatedAt = new Date(),
): Promise<Uint8Array> {
  const document = buildInstrumentDocument(survey, generatedAt);
  const pdf = await PDFDocument.create();
  pdf.setTitle(document.title);
  pdf.setAuthor("Gitter Survey Builder");
  pdf.setSubject("Survey instrument");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const writer: Writer = {
    pdf,
    page: pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    y: PAGE_HEIGHT - MARGIN_TOP,
    regular,
    bold,
  };

  for (const block of document.blocks) {
    drawBlock(writer, block);
  }

  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    const label = `${index + 1} / ${pages.length}`;
    page.drawText(label, {
      x: PAGE_WIDTH - MARGIN_X - regular.widthOfTextAtSize(label, 9),
      y: 28,
      size: 9,
      font: regular,
      color: rgb(0.4, 0.45, 0.52),
    });
  });

  return pdf.save();
}
