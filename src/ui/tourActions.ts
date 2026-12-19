/**
 * Side effects of each guided-tour step, isolated from the card component so
 * the tour UI can be tested without booting the whole world.
 */

import { useSubstrate } from './store';
import { deployPatches, sendDirective, verifyPatches } from './architectActions';
import { runAblationArena } from './simlabActions';
import { listReplays } from '../architect/replays';
import { downloadDossierPng } from './DossierExporter';

export async function runTourStep(step: number): Promise<void> {
  switch (step) {
    case 1:
      // The Bleed is observational: the highlight is the lesson.
      return;
    case 2:
      await sendDirective('Trace the revenue bleed across the full ledger and cite every buried hop.');
      return;
    case 3:
      useSubstrate.getState().setWorkspace('simlab');
      useSubstrate.getState().setDecoyDensity(0.9);
      useSubstrate.getState().requestScalpel();
      await runAblationArena();
      return;
    case 4:
      useSubstrate.getState().setPromptInspectorOpen(true);
      return;
    case 5: {
      const patches = useSubstrate.getState().pendingPatches;
      if (patches.length === 0) return;
      await verifyPatches(patches);
      await deployPatches(patches);
      return;
    }
    default:
      return;
  }
}

/** Jump straight to the buried PDF footnote hop of the flagship replay. */
export function openPdfHop(): void {
  const replay = listReplays().find((r) => r.crisisId === 'crisis-1-ghost-slippage');
  const hop =
    replay?.response.forensic_trace.find((h) => h.hop === 4) ?? replay?.response.forensic_trace[0];
  if (hop) useSubstrate.getState().openLedger(hop.token_offset_approx, hop.log_id, 'evidence');
}

/** Open the Evidence Wall tab of the ledger (causal graph view). */
export function openEvidenceWall(): void {
  useSubstrate.getState().openLedger(0, undefined, 'wall');
}

/** Flip the ablation to 90% adversarial decoys and re-run it.
 */
export function flipDecoys(): void {
  useSubstrate.getState().setDecoyDensity(0.9);
  void runAblationArena();
}

/** Ask the arena to compute the Context Scalpel curve.
 */
export function runScalpel(): void {
  useSubstrate.getState().requestScalpel();
}

/** Export the 1200x675 mission dossier. Returns false when canvas is absent. */
export function exportDossier(): boolean {
  return downloadDossierPng();
}
