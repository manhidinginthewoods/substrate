/**
 * GuidedTour - a non-blocking, dismissible 4-step judge tour.
 *
 * The card drives real actions through `tourActions` (architect trace,
 * ablation, patch deploy) and highlights the relevant pane via
 * `data-tour-target` attributes. AUTO advances on a timer; NEXT steps
 * manually; SKIP dismisses.
 */

import { useEffect, useState } from 'react';
import { useSubstrate } from './store';
import {
  exportDossier,
  flipDecoys,
  openEvidenceWall,
  openPdfHop,
  runScalpel,
  runTourStep,
} from './tourActions';

interface TourStep {
  title: string;
  body: string;
  target: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    title: 'THE SILENT BLEED',
    body: 'Crisis 1 is bleeding Net $/hr while /scripts/ reports zero JS errors. The decay is in the data, not the code.',
    target: 'net',
  },
  {
    title: '1.84M FORENSICS & EVIDENCE WALL',
    body: 'Savant reads the whole ledger and cites every hop. Open the Evidence Wall to see the measured lexical overlap between clues, or the PDF footnote behind the last hop.',
    target: 'architect',
  },
  {
    title: 'CONTEXT SCALPEL & 90% DECOYS',
    body: 'Sweep context size 32K → 4M and watch the equity cliff. Then flood RAG with adversarial decoys: keyword retrieval collapses while Savant holds.',
    target: 'simlab',
  },
  {
    title: 'WIRE-LEVEL SAVANT 1.4 PROOF',
    body: 'The Prompt Inspector shows the live 4-block payload: immutable prefix cache (~99% hit), no temperature, max_tokens ≥ 24,000, strict json_schema.',
    target: 'architect',
  },
  {
    title: 'HOT-DEPLOY & RECOVERY',
    body: 'Verify the patch in the 200x Sim-Lab, hot-deploy it, watch the globe shockwave and Net $/hr recover - then export the mission dossier.',
    target: 'net',
  },
];

export function GuidedTour() {
  const tour = useSubstrate((s) => s.tour);
  const setTourStep = useSubstrate((s) => s.setTourStep);
  const setTourAuto = useSubstrate((s) => s.setTourAuto);
  const closeTour = useSubstrate((s) => s.closeTour);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!tour.open) return;
    void runTourStep(tour.step);
  }, [tour.open, tour.step]);

  useEffect(() => {
    if (!tour.open) return;
    const target = TOUR_STEPS[tour.step - 1]?.target;
    if (!target) return;
    const element = document.querySelector(`[data-tour-target="${target}"]`);
    if (!element) return;
    element.classList.add('tour-highlight');
    return () => element.classList.remove('tour-highlight');
  }, [tour.open, tour.step]);

  useEffect(() => {
    if (!tour.open || !tour.auto) return;
    const timer = setTimeout(() => {
      if (tour.step >= TOUR_STEPS.length) closeTour();
      else setTourStep(tour.step + 1);
    }, 9000);
    return () => clearTimeout(timer);
  }, [tour.open, tour.auto, tour.step, closeTour, setTourStep]);

  if (!tour.open) return null;
  const step = TOUR_STEPS[tour.step - 1];
  if (!step) return null;

  return (
    <div className="fixed bottom-16 left-4 z-40 w-[340px] max-w-[90vw]">
      <div className="panel border-phosphor/40 shadow-[0_0_40px_rgba(34,211,238,0.12)]">
        <div className="panel-header">
          <span>{`GUIDED DEMO · ${tour.step}/${TOUR_STEPS.length}`}</span>
          <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={closeTour}>
            SKIP
          </button>
        </div>
        <div className="space-y-2 p-3">
          <div className="text-[11px] tracking-wide text-phosphor">{step.title}</div>
          <p className="text-[10px] leading-relaxed text-slate-400">{step.body}</p>

          {tour.step === 2 ? (
            <div className="flex gap-1">
              <button type="button" className="btn flex-1 text-[10px]" onClick={openEvidenceWall}>
                OPEN EVIDENCE WALL
              </button>
              <button type="button" className="btn flex-1 text-[10px]" onClick={openPdfHop}>
                OPEN EVIDENCE PDF
              </button>
            </div>
          ) : null}

          {tour.step === 3 ? (
            <div className="flex gap-1">
              <button type="button" className="btn flex-1 text-[10px]" onClick={flipDecoys}>
                FLIP DECOYS 90%
              </button>
              <button type="button" className="btn flex-1 text-[10px]" onClick={runScalpel}>
                RUN SCALPEL
              </button>
            </div>
          ) : null}

          {tour.step === 5 ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="btn flex-1 text-[10px]"
                onClick={() => setExportStatus(exportDossier() ? 'dossier exported' : 'PNG unavailable')}
              >
                EXPORT DOSSIER PNG
              </button>
              {exportStatus ? <span className="text-[9px] text-slate-500">{exportStatus}</span> : null}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              className={`btn text-[10px] ${tour.auto ? 'btn-primary' : ''}`}
              onClick={() => setTourAuto(!tour.auto)}
            >
              AUTO
            </button>
            <div className="flex gap-1">
              {tour.step > 1 ? (
                <button type="button" className="btn text-[10px]" onClick={() => setTourStep(tour.step - 1)}>
                  BACK
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary text-[10px]"
                onClick={() => (tour.step >= TOUR_STEPS.length ? closeTour() : setTourStep(tour.step + 1))}
              >
                {tour.step >= TOUR_STEPS.length ? 'FINISH' : 'NEXT'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
