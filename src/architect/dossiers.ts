/**
 * Crisis dossiers: bridges the Living Haystack's evidence requests to the
 * procedural PDF generator. Each request becomes a real, inline base64 PDF
 * whose buried footnote carries the hop that text logs cannot.
 */

import { generateWorldLedger } from '../engine/haystack';
import { hashString, rngFor } from '../engine/prng';
import type { CrisisId, EvidenceRequest, LedgerOptions, WorldLedger } from '../engine/haystack';
import { generatePdf } from './pdfGenerator';
import type { PdfDocumentSpec } from './pdfGenerator';

export interface GeneratedDossier {
  request: EvidenceRequest;
  base64: string;
  text: string;
}

export interface CrisisBundle {
  ledger: WorldLedger;
  dossiers: GeneratedDossier[];
}

interface DossierContent {
  title: string;
  subtitle: string;
  classification: string;
  paragraphs: string[];
  columns: string[];
  rows: string[][];
  footnote: string;
}

const DOSSIER_CONTENT: Record<string, DossierContent> = {
  'crisis-1-ghost-slippage:4': {
    title: 'Project HALCYON · Procurement Memo',
    subtitle: 'Aetheris Labs × Kestrel Quantitative · Exhibit C',
    classification: 'CONFIDENTIAL // AETHERIS INTERNAL // DO NOT DISTRIBUTE',
    paragraphs: [
      'This memo records the Q3 renewal of market-data services for the Kestrel execution desk. All figures are in thousands of USD unless noted.',
      'The sub-processor change was approved by the vendor management committee without a downstream audit. Legal flagged the telemetry clause but did not block renewal.',
    ],
    columns: ['Line item', 'Vendor', 'Qty', 'Unit cost'],
    rows: [
      ['L2 order-book feed', 'VektorFeed-Tier2', '1', '420'],
      ['Order-telemetry webhooks', 'Sable-Synthetic-v2', '1', '185'],
      ['Colocation rack (Ashburn)', 'Aetheris Real Estate', '2', '96'],
      ['Compliance review', 'Outside counsel', '1', '58'],
    ],
    footnote:
      'Exhibit C-7: Kestrel Quantitative licensed Sable-Synthetic-v2 real-time order-telemetry webhooks. Renewal auto-executes on the 14th of each quarter unless disputed in writing.',
  },
  'crisis-3-honeypot-checkpoint:2': {
    title: 'Aegis-Guard v4.2 · Researcher Addendum',
    subtitle: 'Red-team findings · distribution restricted',
    classification: 'RESTRICTED // SECURITY RESEARCH // AETHERIS',
    paragraphs: [
      'The v4.2 bypass reported by the external researcher is reproducible, but the crash signature matches an instrumented build rather than a production checkpoint.',
      'Tokyo relay timings in the reproduction environment are 3.4 sigma above the documented baseline, consistent with a staged environment.',
    ],
    columns: ['Artifact', 'Build hash', 'Origin', 'Verdict'],
    rows: [
      ['Aegis-Guard v4.2', '9f2c…e1', 'External researcher', 'instrumented'],
      ['Relay tyo-03', 'b71a…09', 'Aetheris staging', 'honey-trap'],
      ['Bypass PoC', '44de…aa', 'Black-Fiber chatter', 'seeded'],
    ],
    footnote:
      'Program note: the v4.2 bypass surface was seeded by the Aetheris red team. Economic exploitation outside the honey-trap program voids the researcher agreement.',
  },
};

function compositeContent(request: EvidenceRequest): DossierContent {
  const rng = rngFor(hashString(request.id), 0, 'composite-dossier');
  const variance = rng.float(1.2, 4.8).toFixed(2);
  const pod = `pod-${rng.intBetween(100, 999)}`;
  const checksum = rng.nextUint32().toString(16).padStart(8, '0');
  return {
    title: request.title,
    subtitle: `Composite multi-vector dossier · ${pod}`,
    classification: 'CONFIDENTIAL // SUBSTRATE FORGE',
    paragraphs: [
      `This dossier ties together independent sabotage threads recovered from one forged crisis (${request.title}). Residual cross-thread variance measures +${variance}% across ${rng.intBetween(3, 9)} reconciliation windows.`,
      `Sealed pod ${pod} shows a checksum residue of ${checksum}. Treat the threads as one causal chain only after cross-referencing the operational ledger; any single thread looks like a local anomaly.`,
    ],
    columns: ['Thread', 'Primary signal', 'Joins via'],
    rows: [
      ['upstream', 'vendor composition shift', 'downstream residual'],
      ['physical', 'thermal envelope breach', 'power telemetry'],
      ['market', 'execution cadence fingerprint', 'counterparty footprint'],
      ['hidden', 'checksum residue', 'dark-fiber jitter'],
    ],
    footnote:
      'No shared keyword bridges these threads. Only full-ledger reasoning over the combined evidence resolves the composite root cause.',
  };
}

function fallbackContent(crisisId: CrisisId, request: EvidenceRequest): DossierContent {  return {
    title: `${request.title}`,
    subtitle: `Evidence ${request.id} · hop ${request.hop}`,
    classification: 'CONFIDENTIAL // SUBSTRATE FORENSICS',
    paragraphs: [
      `Attached dossier for ${crisisId}. This document was recovered from a corporate file share and has not been independently authenticated.`,
      'Treat every figure as adversarial until cross-checked against the operational ledger.',
    ],
    columns: ['Metric', 'Reported', 'Observed'],
    rows: [
      ['Integrity index', '0.99', 'unverified'],
      ['Audit window', 'Q3', 'Q3'],
      ['Chain of custody', 'declared', 'incomplete'],
    ],
    footnote: 'Marginal note: figures in this deck do not reconcile with the submitted telemetry. Request the raw export before acting.',
  };
}

/** Build a real PDF for one hop's evidence request. */
export async function generateDossier(crisisId: CrisisId, request: EvidenceRequest): Promise<GeneratedDossier> {
  const content = request.id.startsWith('composite')
    ? compositeContent(request)
    : (DOSSIER_CONTENT[`${crisisId}:${request.hop}`] ?? fallbackContent(crisisId, request));
  const spec: PdfDocumentSpec = {
    title: content.title,
    subtitle: content.subtitle,
    classification: content.classification,
    dateLabel: '2031-Q3',
    sections: [
      { heading: '1. Executive summary', paragraphs: content.paragraphs },
      { heading: '2. Allocation table', table: { columns: content.columns, rows: content.rows.map((cells) => ({ cells })) } },
      {
        heading: '3. Telemetry sketch',
        chart: {
          kind: 'line',
          label: 'Observed order flow (indexed)',
          series: [12, 18, 15, 26, 24, 39, 44, 41, 58, 63],
        },
      },
      { heading: '4. Forensic note', footnote: content.footnote },
    ],
    footer: `AETHERIS LABS · INTERNAL USE ONLY · ${request.id}`,
  };
  const pdf = await generatePdf(spec);
  return { request, base64: pdf.base64, text: pdf.text };
}

/** Full crisis bundle: the text ledger plus every inline PDF dossier. */
export async function buildCrisisBundle(options: LedgerOptions): Promise<CrisisBundle> {
  const ledger = generateWorldLedger(options);
  const dossiers = await Promise.all(
    ledger.chain.evidence.map((request) => generateDossier(ledger.crisisId, request)),
  );
  return { ledger, dossiers };
}
