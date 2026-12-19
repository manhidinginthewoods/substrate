import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BootOverlay } from './ui/BootOverlay';
import { SettingsModal } from './ui/SettingsModal';
import { ContextGaugeBar } from './ui/ContextGaugeBar';
import { TilingShell } from './ui/TilingShell';
import { TopologyCanvas } from './ui/TopologyCanvas';
import { MarketOrderBook } from './ui/MarketOrderBook';
import { HudWidgets } from './ui/HudWidgets';
import { ArchitectConsole } from './ui/ArchitectConsole';
import { LedgerModal } from './ui/LedgerModal';
import { SimLabArena } from './ui/SimLabArena';
import { TerminalPane } from './ui/TerminalPane';
import { DossierExporter } from './ui/DossierExporter';
import { EndingModal } from './ui/EndingModal';
import { DetectiveScoreboard } from './ui/DetectiveMode';
import { CrisisForge } from './ui/CrisisForge';
import { ShadowOpsPanel } from './ui/ShadowOpsPanel';
import { FleetManager } from './ui/FleetManager';
import { CodexModal } from './ui/CodexModal';
import { RivalsPanel } from './ui/RivalsPanel';
import { EventTicker } from './ui/EventTicker';
import { GuidedTour } from './ui/GuidedTour';
import { useSubstrate } from './ui/store';
import { runAbRace, runAblationArena } from './ui/simlabActions';
import { deployPatches, sendDirective, verifyPatches } from './ui/architectActions';
import { useSubstrateAudio } from './audio/useSubstrateAudio';
import { useSimScheduler } from './ui/useSimScheduler';
import { buildUrlState, copyText, parseUrlState } from './ui/urlState';
import { CommandPalette } from './ui/CommandPalette';
import type { PaletteCommand } from './ui/CommandPalette';
import { ShortcutsModal } from './ui/ShortcutsModal';
import type { CrisisId } from './engine/haystack';

const CRISIS_IDS: readonly CrisisId[] = [
  'crisis-1-ghost-slippage',
  'crisis-2-phantom-megawatt',
  'crisis-3-honeypot-checkpoint',
  'crisis-4-shadow-training',
  'crisis-5-echo-awakening',
];

/** Non-blocking warning below the desktop breakpoint. */
function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  useEffect(() => {
    const onResize = (): void => setNarrow(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return narrow;
}

// Monaco is heavy: keep it out of the initial boot chunk.
const MonacoDeck = lazy(async () => {
  const module = await import('./ui/MonacoDeck');
  return { default: module.MonacoDeck };
});

export default function App() {
  useSubstrateAudio();
  const booted = useSubstrate((s) => s.booted);
  const simSpeed = useSubstrate((s) => s.simSpeed);
  const setSimSpeed = useSubstrate((s) => s.setSimSpeed);
  const tickAction = useSubstrate((s) => s.tick);
  const workspace = useSubstrate((s) => s.workspace);
  const setWorkspace = useSubstrate((s) => s.setWorkspace);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [shadowOpen, setShadowOpen] = useState(false);
  const [fleetOpen, setFleetOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [rivalsOpen, setRivalsOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const vfs = useSubstrate((s) => s.vfs);
  const revision = useSubstrate((s) => s.revision);
  const deepLinkHandled = useRef(false);

  // Boot directly into a shared crisis/forge link without overwriting the save.
  useEffect(() => {
    if (deepLinkHandled.current) return;
    deepLinkHandled.current = true;
    const link = parseUrlState(window.location.search);
    if (link) {
      void (async () => {
        await useSubstrate.getState().bootFromLink(link);
        if (link.script) await useSubstrate.getState().loadSharedScript(link.script);
      })();
    }
  }, []);

  const copyLink = async (): Promise<void> => {
    const state = useSubstrate.getState();
    const url = buildUrlState({
      seed: state.rootSeed,
      activeCrisis: state.activeCrisis,
      forgeVectors: state.forgeVectors,
      ledgerTokens: state.world.ledger.targetTokens,
    });
    const ok = await copyText(url);
    setCopyStatus(ok ? 'COPIED' : 'COPY FAILED');
    window.setTimeout(() => setCopyStatus(null), 1600);
  };
  const lastSpeed = useRef<1 | 5 | 20>(1);
  const theme = useSubstrate((s) => s.settings.theme);
  const scanlines = useSubstrate((s) => s.settings.scanlines);
  const reducedMotion = useSubstrate((s) => s.settings.reducedMotion);
  const narrowViewport = useNarrowViewport();

  useSimScheduler(booted, simSpeed, tickAction);

  // Apply theme + accessibility preferences to the document root.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset['theme'] = theme;
    root.dataset['scanlines'] = scanlines ? 'on' : 'off';
    root.dataset['reducedMotion'] = reducedMotion ? 'true' : 'false';
  }, [theme, scanlines, reducedMotion]);

  useEffect(() => {
    if (simSpeed !== 0) lastSpeed.current = simSpeed;
  }, [simSpeed]);

  // Global shortcuts: Cmd/Ctrl+K palette, Space pause, 1-5 jump.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target;
      const inField =
        target instanceof HTMLElement &&
        (target.tagName.toLowerCase() === 'input' ||
          target.tagName.toLowerCase() === 'textarea' ||
          target.tagName.toLowerCase() === 'select' ||
          target.isContentEditable ||
          target.closest('.monaco-editor') !== null);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
        return;
      }
      if (event.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        return;
      }
      if (inField) return;

      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen((value) => !value);
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        const current = useSubstrate.getState().simSpeed;
        setSimSpeed(current === 0 ? lastSpeed.current : 0);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.key) {
        case '1':
          event.preventDefault();
          setWorkspace('command');
          break;
        case '2':
          event.preventDefault();
          setWorkspace('forensics');
          break;
        case '3':
          event.preventDefault();
          setWorkspace('simlab');
          break;
        case '4':
          event.preventDefault();
          setShadowOpen(true);
          break;
        case '5':
          event.preventDefault();
          setFleetOpen(true);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setSimSpeed, setWorkspace]);

  const commands: PaletteCommand[] = [
    { id: 'ws-command', label: 'Workspace: Command Deck', hint: '1', run: () => setWorkspace('command') },
    { id: 'ws-forensics', label: 'Workspace: Forensics', hint: '2', run: () => setWorkspace('forensics') },
    { id: 'ws-simlab', label: 'Workspace: Sim-Lab', hint: '3', run: () => setWorkspace('simlab') },
    { id: 'open-shadow', label: 'Open Shadow Ops', hint: '4', run: () => setShadowOpen(true) },
    { id: 'open-fleet', label: 'Open Fleet Manager', hint: '5', run: () => setFleetOpen(true) },
    { id: 'open-forge', label: 'Forge Custom Crisis', run: () => setForgeOpen(true) },
    {
      id: 'open-prompt',
      label: 'Inspect Prompt (4-block wire)',
      run: () => useSubstrate.getState().setPromptInspectorOpen(true),
    },
    { id: 'open-ledger', label: 'Open World Ledger', run: () => useSubstrate.getState().openLedger(0) },
    { id: 'open-codex', label: 'Open Codex', run: () => setCodexOpen(true) },
    { id: 'open-rivals', label: 'Open Rivals Intelligence', run: () => setRivalsOpen(true) },
    { id: 'open-dossier', label: 'Open Dossier', run: () => setDossierOpen(true) },
    { id: 'open-settings', label: 'Open Settings', run: () => setSettingsOpen(true) },
    { id: 'run-demo', label: 'Run 60s Demo', run: () => useSubstrate.getState().startTour() },
    { id: 'shortcuts', label: 'Keyboard Shortcuts', run: () => setShortcutsOpen(true) },
    ...CRISIS_IDS.map((id, index) => ({
      id: `crisis-${id}`,
      label: `Crisis ${index + 1}: ${id}`,
      run: () => {
        void useSubstrate.getState().switchCrisis(id);
      },
    })),
    ...vfs
      .list('/scripts/')
      .filter((path) => path.endsWith('.ts'))
      .map((path) => ({
        id: `script-${path}`,
        label: `Script: ${path}`,
        run: () => {
          setWorkspace('command');
          useSubstrate.getState().setActiveScriptPath(path);
        },
      })),
    ...['help', 'ls', 'ps', 'status', 'regions', 'slas', 'audit', 'simlab', 'ablation'].map((cmd) => ({
      id: `term-${cmd}`,
      label: `Terminal: ${cmd}`,
      run: () => {
        setWorkspace('command');
        useSubstrate.getState().setTerminalPrefill(cmd);
      },
    })),
  ];

  return (
    <div className="flex h-full flex-col bg-obsidian text-slate-200" data-revision={revision}>
      {booted ? <ContextGaugeBar /> : null}
      {booted ? <EventTicker /> : null}
      {narrowViewport ? (
        <div
          role="status"
          className="border-b border-amber/40 bg-amber/10 px-3 py-1 text-[10px] leading-relaxed text-amber"
        >
          NARROW VIEWPORT - SUBSTRATE is a desktop cyberdeck. The UI stays usable, but 1280px+ is
          recommended for the full war room.
        </div>
      ) : null}

      <div className="relative min-h-0 flex-1">
        {booted ? (
          <TilingShell
            workspace={workspace}
            onWorkspaceChange={setWorkspace}
            actions={
              <div className="flex gap-1">
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => void copyLink()}>
                  {copyStatus ?? 'COPY LINK'}
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setCodexOpen(true)}>
                  CODEX
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setRivalsOpen(true)}>
                  RIVALS
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setShadowOpen(true)}>
                  SHADOW
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setFleetOpen(true)}>
                  FLEET
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setForgeOpen(true)}>
                  FORGE
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setDossierOpen(true)}>
                  DOSSIER
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => setSettingsOpen(true)}>
                  SETTINGS
                </button>
              </div>
            }
            regions={{
              topology: <TopologyCanvas />,              market: <MarketOrderBook />,
              architect: (
                <ArchitectConsole
                  onSendDirective={sendDirective}
                  onVerifyPatches={verifyPatches}
                  onDeployPatches={deployPatches}
                />
              ),
              editor: (
                <Suspense
                  fallback={
                    <div className="panel flex h-full items-center justify-center text-[10px] tracking-[0.2em] text-slate-500">
                      LOADING SCRIPT IDE…
                    </div>
                  }
                >
                  <MonacoDeck />
                </Suspense>
              ),
              simlab: <SimLabArena onRunRace={runAbRace} onRunAblation={runAblationArena} />,
              hud: <HudWidgets />,
              terminal: <TerminalPane onSimlab={runAbRace} onAblation={runAblationArena} />,
            }}
          />
        ) : (
          <BootOverlay />
        )}
      </div>

      <LedgerModal />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <EndingModal />
      <DetectiveScoreboard />
      <CrisisForge open={forgeOpen} onClose={() => setForgeOpen(false)} />
      <ShadowOpsPanel open={shadowOpen} onClose={() => setShadowOpen(false)} />
      <CodexModal open={codexOpen} onClose={() => setCodexOpen(false)} />
      <RivalsPanel open={rivalsOpen} onClose={() => setRivalsOpen(false)} />

      {fleetOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setFleetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fleet manager"
            className="panel flex max-h-[92vh] w-full max-w-5xl flex-col"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="panel-header">
              <span>FLEET & MODEL ZOO · 6 REGIONAL HUBS</span>
              <button type="button" className="btn px-2 py-0.5" aria-label="Close fleet manager" onClick={() => setFleetOpen(false)}>
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <FleetManager />
            </div>
          </div>
        </div>
      ) : null}

      <GuidedTour />
      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {dossierOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
          onClick={() => setDossierOpen(false)}
        >
          <div className="w-[820px] max-w-full" onClick={(event) => event.stopPropagation()}>
            <DossierExporter />
          </div>
        </div>
      ) : null}
    </div>
  );
}
