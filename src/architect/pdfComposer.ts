/**
 * Procedural corporate-document PDF generator.
 *
 * Builds a self-contained, deterministic PDF dossier with pdf-lib: no external
 * assets, no network access, no wall-clock dates. The public API is
 * synchronous, so the document is assembled from pdf-lib's synchronous
 * building blocks and serialized directly, avoiding `PDFDocument.save()`
 * (which is async and stamps creation dates into the Info dictionary).
 */
import {
  PDFCatalog,
  PDFContext,
  PDFDocument,
  PDFFont,
  PDFPageTree,
  StandardFontEmbedder,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';

export interface PdfTableRow {
  cells: string[];
}

export interface PdfTable {
  columns: string[];
  rows: PdfTableRow[];
}

export interface PdfChart {
  kind: 'line' | 'bar';
  label: string;
  series: number[];
}

export interface PdfSection {
  heading?: string;
  paragraphs?: string[];
  table?: PdfTable;
  chart?: PdfChart;
  footnote?: string;
}

export interface PdfDocumentSpec {
  title: string;
  subtitle?: string;
  classification?: string; // e.g. 'CONFIDENTIAL // AETHERIS INTERNAL'
  dateLabel?: string; // caller-supplied, never read from the clock
  sections: PdfSection[];
  footer?: string;
}

export interface GeneratedPdf {
  base64: string;
  bytes: Uint8Array;
  pageCount: number;
  text: string;
}

// ---------------------------------------------------------------------------
// Geometry and palette
// ---------------------------------------------------------------------------

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const CONTENT_TOP = PAGE_HEIGHT - 56;
const BOTTOM_LIMIT = 70;
const SECTION_GAP = 12;

type InkColor = ReturnType<typeof rgb>;

const INK: InkColor = rgb(0.09, 0.1, 0.11);
const MUTED: InkColor = rgb(0.42, 0.44, 0.46);
const RULE: InkColor = rgb(0.76, 0.77, 0.78);
const HEADER_FILL: InkColor = rgb(0.91, 0.92, 0.93);
const ACCENT: InkColor = rgb(0.12, 0.3, 0.42);

// ---------------------------------------------------------------------------
// Text utilities
// ---------------------------------------------------------------------------

const CHARACTER_REPLACEMENTS: Readonly<Record<string, string>> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2026': '...',
  '\u00A0': ' ',
  '\u2022': '*',
  '\t': '    ',
};

/**
 * Restricts text to the printable ASCII range the standard fonts encode
 * reliably, folding common typographic characters to their ASCII equivalents.
 */
function sanitizeText(text: string): string {
  let result = '';
  for (const character of text) {
    const replacement = CHARACTER_REPLACEMENTS[character];
    if (replacement !== undefined) {
      result += replacement;
      continue;
    }
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint >= 32 && codePoint <= 126) {
      result += character;
    } else if (character !== '\n' && character !== '\r') {
      result += '?';
    }
  }
  return result;
}

/**
 * Greedy word wrap with character-level fallback for words wider than the
 * available line width.
 */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const cleanLine = sanitizeText(rawLine);
    const words = cleanLine.split(/\s+/).filter((word) => word.length > 0);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current.length === 0 ? word : `${current} ${word}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current.length > 0) {
        lines.push(current);
        current = '';
      }
      let chunk = '';
      for (const character of word) {
        const next = chunk + character;
        if (chunk.length > 0 && font.widthOfTextAtSize(next, size) > maxWidth) {
          lines.push(chunk);
          chunk = character;
        } else {
          chunk = next;
        }
      }
      current = chunk;
    }
    if (current.length > 0) {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines : [''];
}

function formatTick(value: number): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  const absolute = Math.abs(value);
  if (absolute >= 10000) {
    return `${Math.round(value / 1000)}k`;
  }
  if (absolute >= 1000) {
    return value.toFixed(0);
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(1);
}

// ---------------------------------------------------------------------------
// Base64 (pure JS, no btoa/Buffer)
// ---------------------------------------------------------------------------

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(bytes: Uint8Array): string {
  let encoded = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = index + 1 < bytes.length ? (bytes[index + 1] ?? 0) : 0;
    const third = index + 2 < bytes.length ? (bytes[index + 2] ?? 0) : 0;
    encoded += BASE64_ALPHABET[first >> 2];
    encoded += BASE64_ALPHABET[((first & 3) << 4) | (second >> 4)];
    encoded +=
      index + 1 < bytes.length ? BASE64_ALPHABET[((second & 15) << 2) | (third >> 6)] : '=';
    encoded += index + 2 < bytes.length ? BASE64_ALPHABET[third & 63] : '=';
  }
  return encoded;
}

// ---------------------------------------------------------------------------
// Synchronous pdf-lib plumbing
// ---------------------------------------------------------------------------

interface PdfDocumentConstructor {
  new (context: PDFContext, ignoreEncryption: boolean, updateMetadata: boolean): PDFDocument;
}

/**
 * `PDFDocument.create` is async only by signature; its body is synchronous.
 * Rebuild the same document graph with public low-level pieces so the whole
 * generator can stay synchronous. `updateMetadata` is false, which keeps the
 * Info dictionary (and therefore any creation date) out of the output.
 */
function createDocument(): PDFDocument {
  const context = PDFContext.create();
  const pageTree = PDFPageTree.withContext(context);
  const pageTreeRef = context.register(pageTree);
  const catalog = PDFCatalog.withContextAndPages(context, pageTreeRef);
  context.trailerInfo.Root = context.register(catalog);
  const DocumentConstructor = PDFDocument as unknown as PdfDocumentConstructor;
  return new DocumentConstructor(context, false, false);
}

type StandardFontName = Parameters<typeof StandardFontEmbedder.for>[0];

/** Embeds a standard font immediately (standard fonts need no async work). */
function embedFont(doc: PDFDocument, fontName: StandardFonts): PDFFont {
  const embedder = StandardFontEmbedder.for(fontName as unknown as StandardFontName);
  const ref = doc.context.nextRef();
  embedder.embedIntoContext(doc.context, ref);
  return PDFFont.of(ref, doc, embedder);
}

interface FontBook {
  body: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  mono: PDFFont;
}

function embedFonts(doc: PDFDocument): FontBook {
  return {
    body: embedFont(doc, StandardFonts.Helvetica),
    bold: embedFont(doc, StandardFonts.HelveticaBold),
    italic: embedFont(doc, StandardFonts.HelveticaOblique),
    mono: embedFont(doc, StandardFonts.Courier),
  };
}

/**
 * Serializes the document synchronously: header, indirect objects with an
 * xref table, trailer dictionary and startxref. No dates or IDs are written.
 */
function serializeDocument(doc: PDFDocument): Uint8Array {
  const bytes: number[] = [];
  const writeAscii = (text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      bytes.push(text.charCodeAt(index) & 0xff);
    }
  };

  writeAscii('%PDF-1.7\n');
  bytes.push(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a);

  const objects = doc.context.enumerateIndirectObjects();
  let maxObjectNumber = 0;
  for (const [ref] of objects) {
    maxObjectNumber = Math.max(maxObjectNumber, ref.objectNumber);
  }
  const offsets = new Array<number>(maxObjectNumber + 1).fill(0);

  for (const [ref, object] of objects) {
    offsets[ref.objectNumber] = bytes.length;
    writeAscii(`${ref.objectNumber} ${ref.generationNumber} obj\n`);
    const buffer = new Uint8Array(object.sizeInBytes());
    object.copyBytesInto(buffer, 0);
    for (let index = 0; index < buffer.length; index += 1) {
      bytes.push(buffer[index] ?? 0);
    }
    writeAscii('\nendobj\n\n');
  }

  const xrefOffset = bytes.length;
  writeAscii(`xref\n0 ${maxObjectNumber + 1}\n`);
  writeAscii('0000000000 65535 f \n');
  for (let objectNumber = 1; objectNumber <= maxObjectNumber; objectNumber += 1) {
    writeAscii(`${String(offsets[objectNumber]).padStart(10, '0')} 00000 n \n`);
  }
  const root = doc.context.trailerInfo.Root;
  writeAscii(
    `trailer\n<< /Size ${maxObjectNumber + 1} /Root ${root === undefined ? '' : root.toString()} >>\n`,
  );
  writeAscii(`startxref\n${xrefOffset}\n%%EOF`);

  return Uint8Array.from(bytes);
}

// ---------------------------------------------------------------------------
// Layout engine
// ---------------------------------------------------------------------------

class PdfComposer {
  readonly drawn: string[] = [];
  pageCount = 0;

  private readonly doc: PDFDocument;
  private readonly fonts: FontBook;
  private readonly spec: PdfDocumentSpec;
  private readonly totalPages: number | null;
  private page: PDFPage;
  private y = 0;

  constructor(doc: PDFDocument, fonts: FontBook, spec: PdfDocumentSpec, totalPages: number | null) {
    this.doc = doc;
    this.fonts = fonts;
    this.spec = spec;
    this.totalPages = totalPages;
    this.page = this.startPage();
  }

  render(): void {
    this.drawTitleBlock();
    for (const section of this.spec.sections) {
      this.drawSection(section);
    }
  }

  private startPage(): PDFPage {
    this.pageCount += 1;
    const page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.page = page;
    this.y = CONTENT_TOP;
    this.drawChrome();
    return page;
  }

  private ensureSpace(space: number): boolean {
    if (this.y - space < BOTTOM_LIMIT) {
      this.startPage();
      return true;
    }
    return false;
  }

  private drawString(
    text: string,
    x: number,
    y: number,
    font: PDFFont,
    size: number,
    color: InkColor,
  ): void {
    const clean = sanitizeText(text);
    if (clean.length === 0) {
      return;
    }
    this.page.drawText(clean, { x, y, size, font, color });
    this.drawn.push(clean);
  }

  private drawRule(y: number, thickness: number, color: InkColor): void {
    this.page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness,
      color,
    });
  }

  private drawChrome(): void {
    const classification = (this.spec.classification ?? 'INTERNAL').toUpperCase();
    this.drawString(classification, MARGIN, PAGE_HEIGHT - 30, this.fonts.bold, 7, MUTED);
    this.drawRule(PAGE_HEIGHT - 38, 0.5, RULE);

    this.drawRule(48, 0.5, RULE);
    if (this.spec.footer !== undefined) {
      this.drawString(this.spec.footer, MARGIN, 34, this.fonts.body, 7, MUTED);
    }
    const pageLabel =
      this.totalPages === null
        ? `Page ${this.pageCount}`
        : `Page ${this.pageCount} of ${this.totalPages}`;
    const pageLabelWidth = this.fonts.body.widthOfTextAtSize(pageLabel, 7);
    this.drawString(pageLabel, PAGE_WIDTH - MARGIN - pageLabelWidth, 34, this.fonts.body, 7, MUTED);
  }

  private drawTitleBlock(): void {
    const titleSize = 17;
    const titleLineHeight = titleSize * 1.3;
    for (const line of wrapText(this.spec.title, this.fonts.bold, titleSize, CONTENT_WIDTH)) {
      this.ensureSpace(titleLineHeight);
      this.drawString(line, MARGIN, this.y - titleSize, this.fonts.bold, titleSize, INK);
      this.y -= titleLineHeight;
    }

    if (this.spec.subtitle !== undefined) {
      const subtitleSize = 10;
      for (const line of wrapText(this.spec.subtitle, this.fonts.body, subtitleSize, CONTENT_WIDTH)) {
        this.ensureSpace(subtitleSize * 1.4);
        this.drawString(line, MARGIN, this.y - subtitleSize, this.fonts.body, subtitleSize, MUTED);
        this.y -= subtitleSize * 1.4;
      }
    }

    if (this.spec.dateLabel !== undefined) {
      this.ensureSpace(14);
      this.drawString(this.spec.dateLabel, MARGIN, this.y - 8, this.fonts.mono, 7.5, MUTED);
      this.y -= 14;
    }

    this.ensureSpace(8);
    this.y -= 4;
    this.drawRule(this.y, 1, INK);
    this.y -= 14;
  }

  private drawSection(section: PdfSection): void {
    if (section.heading !== undefined) {
      const headingSize = 11;
      this.ensureSpace(headingSize * 1.5 + 14);
      this.y -= 4;
      this.drawString(section.heading, MARGIN, this.y - headingSize, this.fonts.bold, headingSize, INK);
      this.y -= headingSize * 1.5;
      this.drawRule(this.y, 0.4, RULE);
      this.y -= 6;
    }

    for (const paragraph of section.paragraphs ?? []) {
      this.drawParagraph(paragraph);
      this.y -= 4;
    }

    if (section.table !== undefined) {
      this.drawTable(section.table);
      this.y -= 6;
    }

    if (section.chart !== undefined) {
      this.drawChart(section.chart);
      this.y -= 6;
    }

    if (section.footnote !== undefined) {
      this.drawFootnote(section.footnote);
    }

    this.y -= SECTION_GAP;
  }

  private drawParagraph(text: string): void {
    const size = 9.5;
    const lineHeight = size * 1.45;
    for (const line of wrapText(text, this.fonts.body, size, CONTENT_WIDTH)) {
      this.ensureSpace(lineHeight);
      this.drawString(line, MARGIN, this.y - size, this.fonts.body, size, INK);
      this.y -= lineHeight;
    }
  }

  private drawFootnote(text: string): void {
    const size = 7.5;
    const lineHeight = size * 1.4;
    this.y -= 4;
    for (const line of wrapText(text, this.fonts.italic, size, CONTENT_WIDTH)) {
      this.ensureSpace(lineHeight);
      this.drawString(line, MARGIN, this.y - size, this.fonts.italic, size, MUTED);
      this.y -= lineHeight;
    }
  }

  private drawTable(table: PdfTable): void {
    const columnCount = Math.max(
      1,
      table.columns.length,
      ...table.rows.map((row) => row.cells.length),
    );
    const fontSize = 7.5;
    const headerSize = 7.5;
    const lineHeight = 1.35;
    const padding = 3.5;

    const columns = Array.from({ length: columnCount }, (_, index) => table.columns[index] ?? '');
    const rows = table.rows.map((row) =>
      Array.from({ length: columnCount }, (_, index) => row.cells[index] ?? ''),
    );

    const naturalWidths = columns.map((column, index) => {
      let width = this.fonts.bold.widthOfTextAtSize(sanitizeText(column), headerSize);
      for (const row of rows) {
        width = Math.max(
          width,
          this.fonts.body.widthOfTextAtSize(sanitizeText(row[index] ?? ''), fontSize),
        );
      }
      return Math.min(Math.max(width + padding * 2, 24), CONTENT_WIDTH / 2);
    });
    const naturalTotal = naturalWidths.reduce((sum, width) => sum + width, 0);
    const widths = naturalWidths.map((width) => (width / naturalTotal) * CONTENT_WIDTH);

    const wrapCells = (cells: string[], font: PDFFont, size: number): string[][] =>
      cells.map((cell, index) =>
        wrapText(cell, font, size, Math.max((widths[index] ?? CONTENT_WIDTH) - padding * 2, 4)),
      );

    const headerLines = wrapCells(columns, this.fonts.bold, headerSize);
    const headerLineCount = Math.max(1, ...headerLines.map((lines) => lines.length));
    const headerHeight = headerLineCount * headerSize * lineHeight + padding * 2;

    const drawHeader = (): void => {
      const top = this.y;
      this.page.drawRectangle({
        x: MARGIN,
        y: top - headerHeight,
        width: CONTENT_WIDTH,
        height: headerHeight,
        color: HEADER_FILL,
      });
      let x = MARGIN;
      for (let column = 0; column < columnCount; column += 1) {
        const lines = headerLines[column] ?? [];
        lines.forEach((line, lineIndex) => {
          const baseline =
            top - padding - headerSize * 0.8 - lineIndex * headerSize * lineHeight;
          this.drawString(line, x + padding, baseline, this.fonts.bold, headerSize, INK);
        });
        x += widths[column] ?? 0;
      }
      this.drawRule(top - headerHeight, 0.6, INK);
      this.y -= headerHeight;
    };

    if (this.y - headerHeight < BOTTOM_LIMIT) {
      this.startPage();
    }

    if (rows.length === 0) {
      drawHeader();
      return;
    }

    const maxRowLines = Math.max(
      1,
      Math.floor((CONTENT_TOP - BOTTOM_LIMIT - headerHeight - padding * 2) / (fontSize * lineHeight)),
    );

    let headerOnPage = false;
    for (const row of rows) {
      const cellLines = wrapCells(row, this.fonts.body, fontSize);
      const lineCount = Math.min(
        Math.max(1, ...cellLines.map((lines) => lines.length)),
        maxRowLines,
      );
      const rowHeight = lineCount * fontSize * lineHeight + padding * 2;

      if (this.y - (rowHeight + (headerOnPage ? 0 : headerHeight)) < BOTTOM_LIMIT) {
        this.startPage();
        headerOnPage = false;
      }
      if (!headerOnPage) {
        drawHeader();
        headerOnPage = true;
      }

      const top = this.y;
      let x = MARGIN;
      for (let column = 0; column < columnCount; column += 1) {
        const lines = (cellLines[column] ?? []).slice(0, lineCount);
        lines.forEach((line, lineIndex) => {
          const baseline = top - padding - fontSize * 0.8 - lineIndex * fontSize * lineHeight;
          this.drawString(line, x + padding, baseline, this.fonts.body, fontSize, INK);
        });
        x += widths[column] ?? 0;
      }

      let separatorX = MARGIN;
      for (let column = 0; column < columnCount - 1; column += 1) {
        separatorX += widths[column] ?? 0;
        this.page.drawLine({
          start: { x: separatorX, y: top },
          end: { x: separatorX, y: top - rowHeight },
          thickness: 0.3,
          color: RULE,
        });
      }
      this.page.drawLine({
        start: { x: MARGIN, y: top },
        end: { x: MARGIN, y: top - rowHeight },
        thickness: 0.3,
        color: RULE,
      });
      this.page.drawLine({
        start: { x: PAGE_WIDTH - MARGIN, y: top },
        end: { x: PAGE_WIDTH - MARGIN, y: top - rowHeight },
        thickness: 0.3,
        color: RULE,
      });
      this.drawRule(top - rowHeight, 0.3, RULE);
      this.y -= rowHeight;
    }
  }

  private drawChart(chart: PdfChart): void {
    const chartHeight = 130;
    const labelHeight = 22;
    const xLabelHeight = 18;
    this.ensureSpace(labelHeight + chartHeight + xLabelHeight + 6);

    const top = this.y;
    this.drawString(chart.label, MARGIN, top - 9, this.fonts.bold, 9, INK);

    const plotLeft = MARGIN + 44;
    const plotRight = PAGE_WIDTH - MARGIN;
    const plotTop = top - labelHeight;
    const plotBottom = plotTop - chartHeight;
    const plotWidth = plotRight - plotLeft;
    const plotHeight = plotTop - plotBottom;

    const values = chart.series.map((value) => (Number.isFinite(value) ? value : 0));

    if (values.length === 0) {
      this.page.drawLine({
        start: { x: plotLeft, y: plotBottom },
        end: { x: plotLeft, y: plotTop },
        thickness: 0.8,
        color: INK,
      });
      this.page.drawLine({
        start: { x: plotLeft, y: plotBottom },
        end: { x: plotRight, y: plotBottom },
        thickness: 0.8,
        color: INK,
      });
      const noData = 'no data';
      const noDataWidth = this.fonts.italic.widthOfTextAtSize(noData, 8);
      this.drawString(
        noData,
        plotLeft + (plotWidth - noDataWidth) / 2,
        plotBottom + plotHeight / 2,
        this.fonts.italic,
        8,
        MUTED,
      );
      this.y = plotBottom - xLabelHeight;
      return;
    }

    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (const value of values) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    if (chart.kind === 'bar') {
      low = Math.min(0, low);
      high = Math.max(0, high);
    }
    if (low === high) {
      low -= 1;
      high += 1;
    } else {
      const padding = (high - low) * 0.08;
      low -= padding;
      high += padding;
    }

    const toY = (value: number): number => plotBottom + ((value - low) / (high - low)) * plotHeight;
    const pointX = (index: number): number => {
      if (values.length === 1) {
        return plotLeft + plotWidth / 2;
      }
      if (chart.kind === 'bar') {
        return plotLeft + (plotWidth * (index + 0.5)) / values.length;
      }
      return plotLeft + (plotWidth * index) / (values.length - 1);
    };

    const divisions = 4;
    for (let index = 0; index <= divisions; index += 1) {
      const y = plotBottom + (plotHeight * index) / divisions;
      if (index > 0 && index < divisions) {
        this.page.drawLine({
          start: { x: plotLeft, y },
          end: { x: plotRight, y },
          thickness: 0.3,
          color: RULE,
        });
      }
      const label = formatTick(low + ((high - low) * index) / divisions);
      const labelWidth = this.fonts.body.widthOfTextAtSize(label, 6.5);
      this.drawString(label, plotLeft - 6 - labelWidth, y - 2.5, this.fonts.body, 6.5, MUTED);
    }

    this.page.drawLine({
      start: { x: plotLeft, y: plotBottom },
      end: { x: plotLeft, y: plotTop },
      thickness: 0.8,
      color: INK,
    });
    this.page.drawLine({
      start: { x: plotLeft, y: plotBottom },
      end: { x: plotRight, y: plotBottom },
      thickness: 0.8,
      color: INK,
    });

    const maxLabels = Math.max(1, Math.floor(plotWidth / 40));
    const step = Math.max(1, Math.ceil(values.length / maxLabels));
    for (let index = 0; index < values.length; index += step) {
      const label = String(index + 1);
      const labelWidth = this.fonts.body.widthOfTextAtSize(label, 6.5);
      const x = pointX(index);
      this.page.drawLine({
        start: { x, y: plotBottom },
        end: { x, y: plotBottom - 3 },
        thickness: 0.4,
        color: INK,
      });
      this.drawString(label, x - labelWidth / 2, plotBottom - 11, this.fonts.body, 6.5, MUTED);
    }

    if (chart.kind === 'line') {
      const points = values.map((value, index) => ({ x: pointX(index), y: toY(value) }));
      for (let index = 1; index < points.length; index += 1) {
        const previous = points[index - 1];
        const current = points[index];
        if (previous === undefined || current === undefined) {
          continue;
        }
        this.page.drawLine({
          start: { x: previous.x, y: previous.y },
          end: { x: current.x, y: current.y },
          thickness: 1.4,
          color: ACCENT,
        });
      }
      for (const point of points) {
        this.page.drawRectangle({
          x: point.x - 1.5,
          y: point.y - 1.5,
          width: 3,
          height: 3,
          color: ACCENT,
        });
      }
    } else {
      const slot = plotWidth / values.length;
      const barWidth = Math.max(2, Math.min(26, slot * 0.6));
      const zeroY = Math.max(plotBottom, Math.min(plotTop, toY(0)));
      values.forEach((value, index) => {
        const centerX = pointX(index);
        const valueY = toY(value);
        const bottom = Math.min(valueY, zeroY);
        const height = Math.max(1, Math.abs(valueY - zeroY));
        this.page.drawRectangle({
          x: centerX - barWidth / 2,
          y: bottom,
          width: barWidth,
          height,
          color: ACCENT,
        });
      });
    }

    this.y = plotBottom - xLabelHeight;
  }
}

interface ComposedDocument {
  doc: PDFDocument;
  drawn: string[];
  pageCount: number;
}

function compose(spec: PdfDocumentSpec, totalPages: number | null): ComposedDocument {
  const doc = createDocument();
  const fonts = embedFonts(doc);
  const composer = new PdfComposer(doc, fonts, spec, totalPages);
  composer.render();
  return { doc, drawn: composer.drawn, pageCount: composer.pageCount };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function generatePdfSync(spec: PdfDocumentSpec): GeneratedPdf {
  // First pass learns the page count so page numbers can read "Page N of M".
  const probe = compose(spec, null);
  const finalDocument = compose(spec, probe.pageCount);
  const bytes = serializeDocument(finalDocument.doc);
  return {
    base64: encodeBase64(bytes),
    bytes,
    pageCount: finalDocument.pageCount,
    text: finalDocument.drawn.join('\n'),
  };
}
