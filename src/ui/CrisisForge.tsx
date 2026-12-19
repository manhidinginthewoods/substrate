/**
 * Infinite Crisis Forge.
 *
 * Pick any seed, a token scale up to 3.5M and 2-4 sabotage vectors. The
 * deterministic engine builds the crisis world from those vectors and the
 * ledger generator produces a fresh haystack instance at that seed and scale.
 */

import { useState } from 'react';
import { FORGE_VECTORS } from '../engine/world';
import type { ForgeVector } from '../engine/world';
import { useSubstrate } from './store';

export const FORGE_SCALES = [200_000, 500_000, 1_000_000, 1_842_610, 2_600_000, 3_500_000] as const;

export interface CrisisForgeProps {
  open: boolean;
  onClose: () => void;
}

export function CrisisForge({ open, onClose }: CrisisForgeProps) {
  const forgeRun = useSubstrate((s) => s.forgeRun);
  const [seed, setSeed] = useState('1337');
  const [target, setTarget] = useState<number>(1_842_610);
  const [vectors, setVectors] = useState<ForgeVector[]>(['vendor-poison', 'cadence-front-run']);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  if (!open) return null;

  const toggle = (vector: ForgeVector): void => {
    setVectors((previous) =>
      previous.includes(vector)
        ? previous.filter((entry) => entry !== vector)
        : previous.length >= 4
          ? previous
          : [...previous, vector],
    );
  };

  const forge = async (): Promise<void> => {
    if (busy || vectors.length < 2 || vectors.length > 4) return;
    const numericSeed = Number.parseInt(seed, 10);
    if (!Number.isFinite(numericSeed)) {
      setStatus('seed must be an integer');
      return;
    }
    const primary = FORGE_VECTORS.find((vector) => vectors.includes(vector.id));
    setBusy(true);
    setStatus(null);
    try {
      await forgeRun({
        seed: numericSeed,
        crisisId: primary?.crisisId ?? 'crisis-1-ghost-slippage',
        targetTokens: target,
        vectors,
      });
      onClose();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div role="dialog" aria-modal="true" aria-label="Forge custom crisis" className="panel w-full max-w-lg">
        <div className="panel-header">
          <span>FORGE CUSTOM CRISIS</span>
          <button type="button" className="btn px-2 py-0.5" aria-label="Close forge" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="space-y-3 p-4">
          <label className="block space-y-1">
            <span className="hud-label">SEED</span>
            <input
              aria-label="Forge seed"
              value={seed}
              onChange={(event) => setSeed(event.target.value)}
              className="w-full rounded border border-hairline bg-obsidian px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-phosphor"
            />
          </label>

          <label className="block space-y-1">
            <span className="hud-label">TOKEN SCALE</span>
            <select
              aria-label="Forge scale"
              value={target}
              onChange={(event) => setTarget(Number(event.target.value))}
              className="w-full rounded border border-hairline bg-obsidian px-2 py-1.5 text-xs text-slate-200"
            >
              {FORGE_SCALES.map((scale) => (
                <option key={scale} value={scale}>
                  {scale.toLocaleString('en-US')} tokens
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <span className="hud-label">SABOTAGE VECTORS · 2-4</span>
            <div className="grid grid-cols-2 gap-1">
              {FORGE_VECTORS.map((vector) => (
                <label
                  key={vector.id}
                  className="flex items-center gap-2 rounded-sm border border-hairline px-2 py-1 text-[10px] text-slate-300"
                >
                  <input
                    type="checkbox"
                    checked={vectors.includes(vector.id)}
                    onChange={() => toggle(vector.id)}
                    className="accent-phosphor"
                  />
                  {vector.label}
                </label>
              ))}
            </div>
          </div>

          <p className="text-[10px] leading-relaxed text-slate-500">
            A fresh deterministic ledger instance is generated at your seed and scale; the selected
            vectors are layered onto the crisis world. Nothing is memorized - change the seed and the
            haystack changes.
          </p>

          {status ? <p className="text-[10px] text-crimson">{status}</p> : null}

          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose}>
              CANCEL
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || vectors.length < 2 || vectors.length > 4}
              onClick={() => void forge()}
            >
              {busy ? 'FORGING…' : 'FORGE'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
