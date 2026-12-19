/**
 * SettingsModal - operator console for keys, doctrine and the audio bus.
 *
 * Every control writes straight through to the Zustand store. SAVE is the only
 * action that touches the deterministic engine: it applies the doctrine
 * guardrails to the live world, then dismisses.
 */

import { useEffect, useRef, useState } from 'react';
import { fmtPct } from './format';
import { endpointModeLabel } from './endpoint';
import { useSubstrate } from './store';
import type { UiSettings } from './store';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

/** Factory defaults mirrored from the store's initial settings. RESET keeps the API key. */
const FACTORY_SETTINGS: Omit<UiSettings, 'apiKey'> = {
  baseUrl: '',
  endpointMode: 'direct',
  snapEnabled: false,
  maxDrawdown: 0.35,
  maxAuditHeat: 80,
  masterVolume: 0.6,
  ambient: 0.7,
  percussion: 0.8,
  tension: 0.6,
  arpeggio: 0.5,
  muted: false,
  theme: 'obsidian',
  scanlines: true,
  reducedMotion: false,
};

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

function SliderRow({ id, label, value, min, max, step, display, onChange }: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="hud-label">
          {label}
        </label>
        <span className="hud-value text-[11px]">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-phosphor"
      />
    </div>
  );
}

const INPUT_CLASS =
  'w-full rounded border border-hairline bg-obsidian px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-phosphor';

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const settings = useSubstrate((state) => state.settings);
  const setSettings = useSubstrate((state) => state.setSettings);
  const exportSave = useSubstrate((state) => state.exportSave);
  const importSave = useSubstrate((state) => state.importSave);
  const wipeSave = useSubstrate((state) => state.wipeSave);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const save = (): void => {
    void useSubstrate.getState().execAction({
      type: 'set-guardrails',
      maxDrawdown: settings.maxDrawdown,
      maxAuditHeat: settings.maxAuditHeat,
    });
    onClose();
  };

  const reset = (): void => {
    setSettings({ ...FACTORY_SETTINGS, apiKey: settings.apiKey });
  };

  const handleExport = async (): Promise<void> => {
    const json = await exportSave();
    if (json === null) {
      setSaveStatus('nothing to export yet');
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `substrate-save-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setSaveStatus('save exported');
  };

  const handleImport = async (file: File): Promise<void> => {
    const text = await file.text();
    const ok = await importSave(text);
    setSaveStatus(ok ? 'save imported and resumed' : 'import failed · invalid save');
  };

  const handleWipe = async (): Promise<void> => {
    await wipeSave();
    setSaveStatus('saved empire wiped');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="panel flex max-h-full w-full max-w-xl flex-col"
      >
        <div className="panel-header shrink-0">
          <span>SETTINGS</span>
          <button
            type="button"
            className="btn px-2 py-0.5"
            aria-label="Close settings"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
          <section className="space-y-3">
            <h2 className="hud-label text-phosphor">SUBQ SAVANT</h2>
            <div className="space-y-1">
              <label htmlFor="settings-api-key" className="hud-label">
                API key
              </label>
              <input
                id="settings-api-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={settings.apiKey}
                onChange={(event) => setSettings({ apiKey: event.target.value })}
                className={INPUT_CLASS}
              />
              <p className="text-[10px] leading-relaxed text-slate-500">
                Stored only in localStorage. Sent only to the configured SubQ endpoint.
              </p>
            </div>
            <div className="space-y-1">
              <label htmlFor="settings-base-url" className="hud-label">
                Base URL
              </label>
              <input
                id="settings-base-url"
                type="text"
                placeholder="https://api.subq.ai/v1"
                spellCheck={false}
                value={settings.baseUrl}
                onChange={(event) => setSettings({ baseUrl: event.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <label className="block space-y-1">
              <span className="hud-label">Endpoint</span>
              <select
                aria-label="Endpoint mode"
                value={settings.endpointMode}
                onChange={(event) =>
                  setSettings({ endpointMode: event.target.value as UiSettings['endpointMode'] })
                }
                className={INPUT_CLASS}
              >
                <option value="proxy">{endpointModeLabel('proxy')}</option>
                <option value="gateway">{endpointModeLabel('gateway')}</option>
                <option value="direct">{endpointModeLabel('direct')}</option>
              </select>
              {settings.endpointMode === 'proxy' ? (
                <p className="text-[10px] leading-relaxed text-slate-500">
                  Forwards to SubQ through this deployment&apos;s edge function - recommended on
                  Vercel.
                </p>
              ) : null}
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={settings.snapEnabled}
                onChange={(event) => setSettings({ snapEnabled: event.target.checked })}
                className="accent-phosphor"
              />
              Snap 1.3 reflex (two-tier)
            </label>
          </section>

          <section className="space-y-3 border-t border-hairline pt-4">
            <h2 className="hud-label text-phosphor">DOCTRINE</h2>
            <SliderRow
              id="settings-max-drawdown"
              label="Max drawdown"
              value={settings.maxDrawdown}
              min={0}
              max={1}
              step={0.01}
              display={fmtPct(settings.maxDrawdown)}
              onChange={(maxDrawdown) => setSettings({ maxDrawdown })}
            />
            <SliderRow
              id="settings-max-audit-heat"
              label="Max audit heat"
              value={settings.maxAuditHeat}
              min={0}
              max={100}
              step={1}
              display={`${Math.round(settings.maxAuditHeat)}%`}
              onChange={(maxAuditHeat) => setSettings({ maxAuditHeat })}
            />
          </section>

          <section className="space-y-3 border-t border-hairline pt-4">
            <h2 className="hud-label text-phosphor">AUDIO MIXER</h2>
            <SliderRow
              id="settings-master-volume"
              label="Master"
              value={settings.masterVolume}
              min={0}
              max={1}
              step={0.01}
              display={`${Math.round(settings.masterVolume * 100)}%`}
              onChange={(masterVolume) => setSettings({ masterVolume })}
            />
            <SliderRow
              id="settings-ambient"
              label="Ambient"
              value={settings.ambient}
              min={0}
              max={1}
              step={0.01}
              display={`${Math.round(settings.ambient * 100)}%`}
              onChange={(ambient) => setSettings({ ambient })}
            />
            <SliderRow
              id="settings-percussion"
              label="Percussion"
              value={settings.percussion}
              min={0}
              max={1}
              step={0.01}
              display={`${Math.round(settings.percussion * 100)}%`}
              onChange={(percussion) => setSettings({ percussion })}
            />
            <SliderRow
              id="settings-tension"
              label="Tension"
              value={settings.tension}
              min={0}
              max={1}
              step={0.01}
              display={`${Math.round(settings.tension * 100)}%`}
              onChange={(tension) => setSettings({ tension })}
            />
            <SliderRow
              id="settings-arpeggio"
              label="Arpeggio"
              value={settings.arpeggio}
              min={0}
              max={1}
              step={0.01}
              display={`${Math.round(settings.arpeggio * 100)}%`}
              onChange={(arpeggio) => setSettings({ arpeggio })}
            />
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={settings.muted}
                onChange={(event) => setSettings({ muted: event.target.checked })}
                className="accent-phosphor"
              />
              Mute
            </label>
          </section>

          <section className="space-y-3 border-t border-hairline pt-4">
            <h2 className="hud-label text-phosphor">APPEARANCE & ACCESSIBILITY</h2>
            <label className="block space-y-1">
              <span className="hud-label">Theme</span>
              <select
                aria-label="Theme"
                value={settings.theme}
                onChange={(event) => setSettings({ theme: event.target.value as UiSettings['theme'] })}
                className={INPUT_CLASS}
              >
                <option value="obsidian">Obsidian Cyan</option>
                <option value="amber">Amber Phosphor</option>
                <option value="emerald">Emerald Terminal</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={settings.scanlines}
                onChange={(event) => setSettings({ scanlines: event.target.checked })}
                className="accent-phosphor"
              />
              CRT scanlines
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={settings.reducedMotion}
                onChange={(event) => setSettings({ reducedMotion: event.target.checked })}
                className="accent-phosphor"
              />
              Reduced motion
            </label>
          </section>

          <section className="space-y-3 border-t border-hairline pt-4">
            <h2 className="hud-label text-phosphor">SAVE DATA</h2>
            <p className="text-[10px] leading-relaxed text-slate-500">
              Autosaves every 10 ticks and on deploy. Includes the world, /scripts/, ctx.db and
              Distilled Priors.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => void handleExport()}>
                EXPORT SAVE
              </button>
              <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
                IMPORT SAVE
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void handleWipe()}>
                WIPE SAVE
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-label="Import save file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleImport(file);
                event.target.value = '';
              }}
            />
            {saveStatus ? <p className="text-[10px] text-phosphor">{saveStatus}</p> : null}
          </section>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-hairline p-3">
          <button type="button" className="btn" onClick={reset}>
            RESET
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            SAVE
          </button>
        </div>
      </div>
    </div>
  );
}
