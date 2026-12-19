import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generatePdf, pdfToDataUri } from '../../src/architect/pdfGenerator';
import type { PdfDocumentSpec } from '../../src/architect/pdfGenerator';

const ascii = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return text;
};

const makeSpec = (overrides: Partial<PdfDocumentSpec> = {}): PdfDocumentSpec => ({
  title: 'AETHERIS OPERATIONS DOSSIER',
  subtitle: 'Quarterly systems review',
  classification: 'CONFIDENTIAL // AETHERIS INTERNAL',
  dateLabel: 'CYCLE 214 // REV 3',
  footer: 'Aetheris Holdings - internal distribution only',
  sections: [
    {
      heading: 'Revenue Integrity Review',
      paragraphs: [
        'The reconciliation window closed without incident. All settlement ' +
          'ledgers matched the clearing house records within tolerance.',
      ],
      footnote: 'Forensic note: ledger drift detected in Q3.',
    },
    {
      heading: 'Segment Performance',
      table: {
        columns: ['Period', 'Revenue', 'Variance'],
        rows: [
          { cells: ['Q1', '128400', '+4.2%'] },
          { cells: ['Q2', '131980', '+2.8%'] },
          { cells: ['Q3', '127410', '-3.5%'] },
        ],
      },
    },
    {
      heading: 'Trajectory',
      chart: { kind: 'line', label: 'Revenue trajectory', series: [12, 18, 15, 22, 19, 26] },
    },
  ],
  ...overrides,
});

describe('generatePdf', async () => {
  it('emits a well-formed PDF envelope', async () => {
    const pdf = await generatePdf(makeSpec());
    const raw = ascii(pdf.bytes);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw.endsWith('%%EOF')).toBe(true);
  });

  it('round-trips base64 back to the same bytes', async () => {
    const pdf = await generatePdf(makeSpec());
    expect(new Uint8Array(Buffer.from(pdf.base64, 'base64'))).toEqual(pdf.bytes);
    expect(Buffer.from(pdf.bytes).toString('base64')).toBe(pdf.base64);
  });

  it('can be loaded by pdf-lib with the reported page count', async () => {
    const pdf = await generatePdf(makeSpec());
    const loaded = await PDFDocument.load(pdf.bytes);
    expect(loaded.getPageCount()).toBe(pdf.pageCount);
  });

  it('is deterministic for identical specs', async () => {
    const spec = makeSpec();
    expect((await generatePdf(spec)).base64).toBe((await generatePdf(spec)).base64);
  });

  it('paginates a long document across multiple pages', async () => {
    const filler =
      'Substrate telemetry streams were folded into the quarterly archive and ' +
      'checked against the reference ledger for consistency across all shards. ';
    const sections = Array.from({ length: 24 }, (_, index) => ({
      heading: `Appendix ${index + 1}`,
      paragraphs: [filler.repeat(3), filler.repeat(2)],
      footnote: `Footnote ${index + 1}: archival hash chain verified.`,
    }));
    const pdf = await generatePdf(makeSpec({ sections }));
    expect(pdf.pageCount).toBeGreaterThanOrEqual(2);
  });

  it('embeds the title, headings and footnotes in the extracted text', async () => {
    const pdf = await generatePdf(
      makeSpec({
        title: 'FORENSIC LEDGER AUDIT',
        sections: [
          {
            heading: 'Revenue Integrity Review',
            paragraphs: ['The reconciliation window closed without incident.'],
            footnote: 'Forensic note: ledger drift detected in Q3.',
          },
        ],
      }),
    );
    expect(pdf.text).toContain('FORENSIC LEDGER AUDIT');
    expect(pdf.text).toContain('Revenue Integrity Review');
    expect(pdf.text).toContain('Forensic note: ledger drift detected in Q3.');
  });

  it('renders tables and line/bar charts without throwing', async () => {
    const pdf = await generatePdf(
      makeSpec({
        sections: [
          {
            heading: 'Ledger Table',
            table: {
              columns: ['Period', 'Revenue', 'Notes'],
              rows: [
                { cells: ['Q1', '128400', 'Nominal'] },
                { cells: ['Q2', '131980', 'Ledger drift'] },
              ],
            },
          },
          { heading: 'Line', chart: { kind: 'line', label: 'Line series', series: [3, 9, 4, 12] } },
          { heading: 'Bar', chart: { kind: 'bar', label: 'Bar series', series: [8, 12, 6, 14] } },
          { heading: 'Empty', chart: { kind: 'line', label: 'No signal', series: [] } },
          { heading: 'Single', chart: { kind: 'bar', label: 'Single point', series: [7] } },
        ],
      }),
    );
    expect(pdf.pageCount).toBeGreaterThanOrEqual(1);
    expect(pdf.text).toContain('Ledger drift');
    expect(pdf.text).toContain('Line series');
    expect(pdf.text).toContain('Bar series');
    expect(pdf.text).toContain('No signal');
  });

  it('paginates a very long table', async () => {
    const rows = Array.from({ length: 80 }, (_, index) => ({
      cells: [
        `ROW-${String(index + 1).padStart(3, '0')}`,
        `Ledger entry ${index + 1} reconciled against shard ${index % 7}`,
        index % 2 === 0 ? 'NOMINAL' : 'FLAGGED',
      ],
    }));
    const pdf = await generatePdf(
      makeSpec({
        sections: [
          {
            heading: 'Full Ledger Export',
            table: { columns: ['ID', 'Description', 'Status'], rows },
          },
        ],
      }),
    );
    expect(pdf.pageCount).toBeGreaterThanOrEqual(2);
  });

  it('still yields one valid page when there are no sections', async () => {
    const pdf = await generatePdf({ title: 'Empty dossier', sections: [] });
    expect(pdf.pageCount).toBe(1);
    const loaded = await PDFDocument.load(pdf.bytes);
    expect(loaded.getPageCount()).toBe(1);
  });
});

describe('pdfToDataUri', async () => {
  it('prefixes the base64 payload with the PDF media type', async () => {
    const pdf = await generatePdf(makeSpec());
    const uri = pdfToDataUri(pdf);
    expect(uri.startsWith('data:application/pdf;base64,')).toBe(true);
    expect(uri).toBe(`data:application/pdf;base64,${pdf.base64}`);
  });
});
