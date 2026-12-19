/**
 * ScratchQuickstart - "Day 1 in 2027" onboarding card.
 *
 * Only appears in Scratch mode. Each step is checked against live state:
 * capacity grew since mount, an SLA is active, a script was added, and a
 * bounty was cleared at 5x+ speed.
 */

import { useEffect, useRef, useState } from 'react';
import { useSubstrate } from './store';

export interface QuickstartStep {
  id: string;
  label: string;
  done: boolean;
}

export interface QuickstartSignals {
  pods: number;
  baselinePods: number | null;
  activeSlas: number;
  scriptCount: number;
  simSpeed: number;
  bountiesCompleted: number;
}

export const STARTER_SCRIPT_COUNT = 4;

export function quickstartSteps(signals: QuickstartSignals): QuickstartStep[] {
  return [
    {
      id: 'capacity',
      label: 'Provision a pod in Fleet / OpsBar',
      done: signals.baselinePods !== null && signals.pods > signals.baselinePods,
    },
    { id: 'sla', label: 'Place a model & accept an SLA', done: signals.activeSlas > 0 },
    {
      id: 'script',
      label: 'Insert a starter snippet in Monaco',
      done: signals.scriptCount > STARTER_SCRIPT_COUNT,
    },
    {
      id: 'bounty',
      label: 'Crank speed to 5x and clear your first Bounty',
      done: signals.simSpeed >= 5 && signals.bountiesCompleted > 0,
    },
  ];
}

export function ScratchQuickstart() {
  const world = useSubstrate((s) => s.world);
  const preset = useSubstrate((s) => s.preset);
  const vfs = useSubstrate((s) => s.vfs);
  const simSpeed = useSubstrate((s) => s.simSpeed);
  const revision = useSubstrate((s) => s.revision);
  const [dismissed, setDismissed] = useState(false);
  const baselinePods = useRef<number | null>(null);

  const pods = Object.values(world.regions).reduce((sum, region) => sum + region.pods.length, 0);

  useEffect(() => {
    setDismissed(false);
    baselinePods.current = preset === 'scratch' ? pods : null;
    // Capture the baseline when entering Scratch (pods read at that moment).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  if (preset !== 'scratch' || dismissed) return null;

  const steps = quickstartSteps({
    pods,
    baselinePods: baselinePods.current,
    activeSlas: world.slas.filter((contract) => contract.status === 'active').length,
    scriptCount: vfs.list('/scripts/').filter((path) => path.endsWith('.ts')).length,
    simSpeed,
    bountiesCompleted: world.bountyState?.completed.length ?? 0,
  });
  const done = steps.filter((step) => step.done).length;

  return (
    <div data-revision={revision} className="rounded-sm border border-phosphor/30 bg-phosphor/5 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="hud-label text-phosphor">ERA I QUICKSTART · DAY 1 IN 2027 · {done}/4</span>
        <button
          type="button"
          className="text-[10px] text-slate-500 hover:text-slate-200"
          aria-label="Dismiss quickstart"
          onClick={() => setDismissed(true)}
        >
          ✕
        </button>
      </div>
      <ol className="mt-1 space-y-0.5">
        {steps.map((step, index) => (
          <li
            key={step.id}
            className={`flex items-center gap-1.5 text-[10px] ${step.done ? 'text-emerald' : 'text-slate-400'}`}
          >
            <span>{step.done ? '✓' : '○'}</span>
            <span>
              {index + 1}. {step.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
