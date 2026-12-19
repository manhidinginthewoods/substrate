/**
 * Public PDF facade.
 *
 * The heavy composer (and pdf-lib with it) lives in `pdfComposer.ts` and is
 * loaded on demand, so the initial entry bundle never pays for PDF generation.
 * The API is async and stable: callers await `generatePdf(spec)`.
 */

import type { GeneratedPdf, PdfDocumentSpec } from './pdfComposer';

export type {
  PdfChart,
  PdfDocumentSpec,
  PdfSection,
  PdfTable,
  PdfTableRow,
  GeneratedPdf,
} from './pdfComposer';

export async function generatePdf(spec: PdfDocumentSpec): Promise<GeneratedPdf> {
  const { generatePdfSync } = await import('./pdfComposer');
  return generatePdfSync(spec);
}

export function pdfToDataUri(pdf: GeneratedPdf): string {
  return `data:application/pdf;base64,${pdf.base64}`;
}
