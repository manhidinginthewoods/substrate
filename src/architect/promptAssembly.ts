/**
 * Live 4-block prompt assembly for SubQ Savant 1.4.
 *
 * One code path feeds both the real API call and the Prompt Inspector, so the
 * wire view can never drift from what is actually sent.
 */

import { createPromptLedger } from './promptLedger';
import type { PromptLedger } from './promptLedger';
import { generateDossier } from './dossiers';
import { ARCHITECT_RESPONSE_SCHEMA } from './types';
import type { WorldLedger } from '../engine/haystack';
import type { Vfs } from '../runtime/vfs';

export interface AssemblePromptOptions {
  worldSeed: number;
  ledger: WorldLedger;
  vfs: Vfs;
  directive: string;
  /** Extra lines appended to the dynamic tail (e.g. repair diagnostics). */
  extraTail?: string[];
  /** Prior turns of this session; kept in Block 4 so Blocks 1-3 stay identical. */
  history?: ReadonlyArray<{ role: string; content: string }>;
  /** The SDK contract text (Vite ?raw in the UI, fs in the CLI). */
  sdkContract?: string;
}

/** Build the exact prefix-cached 4-block prompt for a Savant turn. */
export async function assembleArchitectPrompt(options: AssemblePromptOptions): Promise<PromptLedger> {
  const { worldSeed, ledger, vfs, directive, extraTail = [], history = [], sdkContract = '' } = options;
  const dossiers = await Promise.all(
    ledger.chain.evidence.map((request) => generateDossier(ledger.chain.id, request)),
  );

  const prompt = createPromptLedger({
    seed: worldSeed,
    systemPrompt: [
      "You are SUBSTRATE's Chief Architect, subq-savant-1.4. Read the full ledger and return ONLY JSON matching ArchitectResponse.",
      'Never invent token offsets. Patches must be complete TypeScript.',
      'Return 2-4 patches with complete file contents. Never return an empty patches array.',
      'The Sim-Lab objective is final equity: protect SLA quality (verifier drift, poisoned feeds)',
      'and avoid needless capital spend unless a hub is actually throttled.',
      '',
      'SDK contract:',
      sdkContract,
      '',
      'JSON schema:',
      JSON.stringify(ARCHITECT_RESPONSE_SCHEMA),
    ].join('\n'),
    loreCorpus: [
      `Crisis: ${ledger.chain.title}`,
      `Symptom: ${ledger.chain.symptom}`,
      ...dossiers.map(
        (d) =>
          `EVIDENCE ${d.request.id} (${d.request.title}, hop ${d.request.hop}) inline base64 PDF:\n${d.base64}`,
      ),
    ].join('\n\n'),
  });

  for (let i = 0; i < ledger.entries.length; i += 40) {
    prompt.appendLedgerChunk(
      ledger.entries
        .slice(i, i + 40)
        .map((entry) => `[${entry.stream} @${entry.tokenOffset}] ${entry.text}`)
        .join('\n'),
    );
  }

  prompt.setDynamicTail(
    [
      'VIRTUAL REPO /scripts:',
      ...vfs
        .list('/scripts/')
        .filter((path) => path.endsWith('.ts'))
        .map((path) => `--- ${path} ---\n${vfs.read(path) ?? ''}`),
      '',
      ...(history.length > 0
        ? ['CONVERSATION HISTORY (this session):', ...history.map((turn) => `${turn.role}: ${turn.content}`), '']
        : []),
      `DIRECTIVE: ${directive}`,
      ...extraTail,
    ].join('\n'),
  );

  return prompt;
}
