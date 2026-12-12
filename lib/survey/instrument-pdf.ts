import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { SurveyRecord } from "./catalog";
import { buildInstrumentDocument, type InstrumentBlock } from "./instrument";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 50;
const MARGIN_TOP = 52;
const MARGIN_BOTTOM = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const INK = rgb(0.1, 0.13, 0.18);
const MUTED = rgb(0.35, 0.4, 0.48);
const LINE = rgb(0.72, 0.76, 0.82);
const FIELD = rgb(0.97, 0.98, 0.99);
const LOGIC_BG = rgb(0.95, 0.96, 0.98);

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
  italic: PDFFont;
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

function drawMarker(
  writer: Writer,
  marker: "circle" | "square",
  x: number,
  y: number,
): void {
  if (marker === "circle") {
    writer.page.drawCircle({
      x: x + 5,
      y: y + 4,
      size: 4.2,
      borderColor: INK,
      borderWidth: 0.9,
    });
    return;
  }
  writer.page.drawRectangle({
    x,
    y,
    width: 9,
    height: 9,
    borderColor: INK,
    borderWidth: 0.9,
  });
}

function drawChoice(
  writer: Writer,
  marker: "circle" | "square",
  text: string,
  writeIn = false,
): void {
  const lines = wrapText(text, writer.regular, 10.5, CONTENT_WIDTH - 22);
  const height = lines.length * 13.5 + (writeIn ? 16 : 2);
  ensureSpace(writer, height);
  drawMarker(writer, marker, MARGIN_X + 2, writer.y - 11);
  drawLines(writer, lines, {
    font: writer.regular,
    size: 10.5,
    color: INK,
    indent: 18,
    gap: 1,
  });
  if (writeIn) {
    drawInputField(writer, 22, MARGIN_X + 20);
  }
}

function drawInputField(writer: Writer, height: number, x = MARGIN_X): void {
  ensureSpace(writer, height + 6);
  const width = CONTENT_WIDTH - (x - MARGIN_X);
  writer.page.drawRectangle({
    x,
    y: writer.y - height,
    width,
    height,
    color: FIELD,
    borderColor: LINE,
    borderWidth: 0.8,
  });
  writer.y -= height + 6;
}

function drawSectionIntro(writer: Writer, text: string): void {
  const lines = wrapText(text, writer.italic, 10.5, CONTENT_WIDTH - 16);
  const height = lines.length * 13.5 + 10;
  ensureSpace(writer, height);
  writer.page.drawRectangle({
    x: MARGIN_X,
    y: writer.y - height + 4,
    width: 3,
    height: height - 6,
    color: rgb(0.55, 0.64, 0.82),
  });
  drawLines(writer, lines, {
    font: writer.italic,
    size: 10.5,
    color: MUTED,
    indent: 12,
    gap: 6,
  });
}

function drawLogic(writer: Writer, lines: string[]): void {
  const wrapped = lines.flatMap((line) => wrapText(line, writer.regular, 9.5, CONTENT_WIDTH - 24));
  const height = 18 + wrapped.length * 12.5 + 8;
  ensureSpace(writer, height);
  writer.page.drawRectangle({
    x: MARGIN_X,
    y: writer.y - height,
    width: CONTENT_WIDTH,
    height,
    color: LOGIC_BG,
    borderColor: LINE,
    borderWidth: 0.6,
  });
  writer.page.drawText("Skip logic", {
    x: MARGIN_X + 10,
    y: writer.y - 13,
    size: 9,
    font: writer.bold,
    color: MUTED,
  });
  writer.y -= 18;
  drawLines(writer, wrapped, {
    font: writer.regular,
    size: 9.5,
    color: INK,
    indent: 10,
    gap: 8,
  });
}

function drawLikert(
  writer: Writer,
  block: Extract<InstrumentBlock, { kind: "likert" }>,
): void {
  const values: number[] = [];
  const step = block.max >= block.min ? 1 : -1;
  for (let value = block.min; step > 0 ? value <= block.max : value >= block.max; value += step) {
    values.push(value);
    if (values.length > 15) {
      break;
    }
  }
  const slot = Math.min(36, CONTENT_WIDTH / Math.max(values.length, 1));
  const width = slot * values.length;
  const startX = MARGIN_X + (CONTENT_WIDTH - width) / 2;
  ensureSpace(writer, 52);
  values.forEach((value, index) => {
    const cx = startX + slot * index + slot / 2;
    writer.page.drawCircle({
      x: cx,
      y: writer.y - 16,
      size: 8,
      borderColor: INK,
      borderWidth: 0.9,
    });
    const label = String(value);
    writer.page.drawText(label, {
      x: cx - writer.regular.widthOfTextAtSize(label, 8) / 2,
      y: writer.y - 19,
      size: 8,
      font: writer.regular,
      color: INK,
    });
  });
  writer.y -= 30;
  const left = pdfText(block.minLabel ?? "");
  const right = pdfText(block.maxLabel ?? "");
  if (left || right) {
    ensureSpace(writer, 16);
    if (left) {
      writer.page.drawText(left, {
        x: startX,
        y: writer.y - 10,
        size: 9,
        font: writer.regular,
        color: MUTED,
      });
    }
    if (right) {
      writer.page.drawText(right, {
        x: startX + width - writer.regular.widthOfTextAtSize(right, 9),
        y: writer.y - 10,
        size: 9,
        font: writer.regular,
        color: MUTED,
      });
    }
    writer.y -= 16;
  }
  writer.y -= 4;
}

function drawMatrix(
  writer: Writer,
  block: Extract<InstrumentBlock, { kind: "matrix" }>,
): void {
  const rowWidth = 150;
  const colWidth = Math.max(52, (CONTENT_WIDTH - rowWidth) / Math.max(block.columns.length, 1));
  const headerLines = block.columns.map((column) =>
    wrapText(column, writer.regular, 8, colWidth - 8),
  );
  const headerHeight = Math.max(22, Math.max(...headerLines.map((lines) => lines.length), 1) * 10 + 8);

  const drawHeader = () => {
    ensureSpace(writer, headerHeight + 22);
    writer.page.drawRectangle({
      x: MARGIN_X,
      y: writer.y - headerHeight,
      width: CONTENT_WIDTH,
      height: headerHeight,
      color: rgb(0.95, 0.96, 0.98),
      borderColor: LINE,
      borderWidth: 0.6,
    });
    headerLines.forEach((lines, index) => {
      lines.forEach((line, lineIndex) => {
        const textWidth = writer.regular.widthOfTextAtSize(line, 8);
        writer.page.drawText(line, {
          x: MARGIN_X + rowWidth + colWidth * index + (colWidth - textWidth) / 2,
          y: writer.y - 12 - lineIndex * 10,
          size: 8,
          font: writer.regular,
          color: MUTED,
        });
      });
    });
    writer.y -= headerHeight;
  };

  drawHeader();
  for (const row of block.rows) {
    const rowLines = wrapText(row, writer.regular, 9, rowWidth - 10);
    const rowHeight = Math.max(22, rowLines.length * 11 + 8);
    if (writer.y - rowHeight < MARGIN_BOTTOM) {
      addPage(writer);
      drawHeader();
    }
    writer.page.drawRectangle({
      x: MARGIN_X,
      y: writer.y - rowHeight,
      width: CONTENT_WIDTH,
      height: rowHeight,
      borderColor: LINE,
      borderWidth: 0.6,
    });
    rowLines.forEach((line, index) => {
      writer.page.drawText(line, {
        x: MARGIN_X + 6,
        y: writer.y - 14 - index * 11,
        size: 9,
        font: writer.regular,
        color: INK,
      });
    });
    block.columns.forEach((_, index) => {
      const cx = MARGIN_X + rowWidth + colWidth * index + colWidth / 2;
      const cy = writer.y - rowHeight / 2;
      if (block.multiple) {
        writer.page.drawRectangle({
          x: cx - 4.5,
          y: cy - 4.5,
          width: 9,
          height: 9,
          borderColor: INK,
          borderWidth: 0.8,
        });
      } else {
        writer.page.drawCircle({
          x: cx,
          y: cy,
          size: 4.2,
          borderColor: INK,
          borderWidth: 0.8,
        });
      }
    });
    writer.y -= rowHeight;
  }
  writer.y -= 6;
}

function drawBlock(writer: Writer, block: InstrumentBlock): void {
  if (block.kind === "spacer") {
    writer.y -= 8;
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
  if (block.kind === "label") {
    drawLines(writer, wrapText(block.text, writer.regular, 11, CONTENT_WIDTH), {
      font: writer.regular,
      size: 11,
      color: MUTED,
      gap: 4,
    });
    return;
  }
  if (block.kind === "sectionIntro") {
    drawSectionIntro(writer, block.text);
    return;
  }
  if (block.kind === "note") {
    drawLines(writer, wrapText(block.text, writer.regular, 10, CONTENT_WIDTH), {
      font: writer.regular,
      size: 10,
      color: MUTED,
      gap: 3,
    });
    return;
  }
  if (block.kind === "logic") {
    drawLogic(writer, block.lines);
    return;
  }
  if (block.kind === "choice") {
    drawChoice(writer, block.marker, block.text, block.writeIn);
    return;
  }
  if (block.kind === "likert") {
    drawLikert(writer, block);
    return;
  }
  if (block.kind === "matrix") {
    drawMatrix(writer, block);
    return;
  }
  if (block.kind === "rank") {
    const lines = wrapText(block.text, writer.regular, 10.5, CONTENT_WIDTH - 28);
    ensureSpace(writer, lines.length * 13.5 + 2);
    writer.page.drawText(`${block.index}.`, {
      x: MARGIN_X + 2,
      y: writer.y - 11,
      size: 10.5,
      font: writer.bold,
      color: INK,
    });
    drawLines(writer, lines, {
      font: writer.regular,
      size: 10.5,
      color: INK,
      indent: 22,
      gap: 1,
    });
    return;
  }
  if (block.kind === "answer") {
    drawInputField(writer, block.lines > 1 ? 54 : 22);
    return;
  }
  if (block.kind === "bullet") {
    const lines = wrapText(block.text, writer.regular, 10.5, CONTENT_WIDTH - 14);
    drawLines(writer, lines.map((line, index) => (index === 0 ? `- ${line}` : `  ${line}`)), {
      font: writer.regular,
      size: 10.5,
      color: INK,
      indent: 8,
      gap: 1,
    });
    return;
  }
  drawLines(writer, wrapText(block.text, writer.regular, 10.5, CONTENT_WIDTH), {
    font: writer.regular,
    size: 10.5,
    color: INK,
    gap: 6,
  });
}

function keepTogetherHeight(blocks: InstrumentBlock[], index: number): number {
  const block = blocks[index];
  if (block.kind !== "heading" && block.kind !== "subheading") {
    return 0;
  }
  let height = block.kind === "heading" ? 36 : 32;
  const next = blocks[index + 1];
  if (next?.kind === "label") {
    height += 22;
  }
  if (next?.kind === "sectionIntro") {
    height += 36;
  }
  const after = next?.kind === "label" ? blocks[index + 2] : next;
  if (after?.kind === "likert") {
    height += 52;
  } else if (after?.kind === "matrix") {
    height += 70;
  } else if (after?.kind === "choice" || after?.kind === "rank" || after?.kind === "answer") {
    height += 28;
  }
  return height;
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
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const writer: Writer = {
    pdf,
    page: pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    y: PAGE_HEIGHT - MARGIN_TOP,
    regular,
    bold,
    italic,
  };

  document.blocks.forEach((block, index) => {
    const keep = keepTogetherHeight(document.blocks, index);
    if (keep > 0) {
      ensureSpace(writer, keep);
    }
    drawBlock(writer, block);
  });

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
