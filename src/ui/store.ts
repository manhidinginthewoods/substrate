/**
 * Zustand store - the UI's thin projection over the deterministic engine.
 *
 * Owns the live world mirror, the virtual script repo, the sandbox client
 * (a Web Worker in the browser), the save-game lifecycle, ending/prestige
 * flow, and pure UI state.
 *
 * The sandbox client owns the authoritative world; `tick()` pulls a fresh
 * snapshot back into the store and bumps `revision` so components re-render.
 * Saves are taken from the sandbox snapshot so the world, `/scripts/` and
 * `ctx.db` are captured atomically.
 */

import { create } from 'zustand';
import { createWorld, createCrisisWorld, applyForgeVector, FORGE_VECTORS } from '../engine/world';
import type { ForgeVector } from '../engine/world';
import { createVfs, vfsForPreset } from '../runtime/vfs';
import { createPersistence } from '../runtime/persistence';
import type { Persistence, SaveGame, SaveSummary } from '../runtime/persistence';
import { createSandboxClient } from './sandboxClient';
import type { SandboxClient } from './sandboxClient';
import { autoPlaceModel } from '../engine/sla';
import { reportedCalibration } from '../engine/agents';
import { HARDWARE_CATALOG } from '../engine/grid';
import type { Vfs } from '../runtime/vfs';
import type { Doctrine, HardwareTier, PlayerAction, WorldState } from '../engine/types';
import type { ArchitectPatch, ForensicHop } from '../architect/types';
import type { ScriptedRaceResult } from '../runtime/simlabRunner';
import type { AblationResult } from '../engine/ablation';
import type { CrisisId } from '../engine/haystack';
import type { DeepLinkState } from './urlState';
import type { EndpointMode } from './endpoint';
import {
  ACT_ROMAN,
  CAMPAIGN_ACTS,
  clearCampaignAct as clearCampaignActState,
  createCampaignState,
} from '../engine/campaign';
import type { CampaignState, ClearActInput } from '../engine/campaign';
import { unlockedCodexIds } from '../engine/codex';
import type { FlamegraphRow } from '../runtime/profiler';
import type { SandboxLogEntry } from '../runtime/sandbox';

export type BootPreset = 'crisis' | 'scratch';

export interface ArchitectMessage {
  id: string;
  role: 'player' | 'architect' | 'system';
  content: string;
  hops?: ForensicHop[];
  patches?: ArchitectPatch[];
  streaming?: boolean;
}

export type UiTheme = 'obsidian' | 'amber' | 'emerald';

export interface UiSettings {
  apiKey: string;
  baseUrl: string;
  endpointMode: EndpointMode;
  snapEnabled: boolean;
  maxDrawdown: number;
  maxAuditHeat: number;
  masterVolume: number;
  ambient: number;
  percussion: number;
  tension: number;
  arpeggio: number;
  muted: boolean;
  theme: UiTheme;
  scanlines: boolean;
  reducedMotion: boolean;
}

export interface SimlabUiState {
  running: boolean;
  progress: Array<{ run: 'baseline' | 'candidate'; tick: number; equity: number }>;
  result: ScriptedRaceResult | null;
  ablation: AblationResult | null;
  ablationRunning: boolean;
  error: string | null;
}

export interface LedgerUiState {
  open: boolean;
  tokenOffset: number;
  highlightLogId: string | null;
  tab?: 'ledger' | 'evidence' | 'wall';
}

export interface ContextTelemetry {
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  costUsd: number;
  ttftMs: number;
}

export interface PrefixCacheState {
  streak: number;
  lastPrefixHash: string | null;
  promptTokens: number;
  cachedTokens: number;
}

/** One bounded rolling telemetry frame for the HUD charts. */
export interface TelemetrySample {
  tick: number;
  capital: number;
  netPerHour: number;
  gridTelemetry: number;
  regulatoryKyc: number;
  corporateThreat: number;
  trueCalibration: number;
  selfConfidence: number;
  /** Consensus-verified calibration when a report was run recently, else null. */
  verifiedCalibration: number | null;
}

export interface DetectiveState {
  active: boolean;
  startedAt: number | null;
  elapsedMs: number | null;
  outcome: 'solved' | 'savant' | null;
  equityGain: number;
}

export type DeploySource = 'manual' | 'architect' | 'snippet' | 'rollback';

export interface DeploySnapshot {
  id: number;
  tick: number;
  label: string;
  source: DeploySource;
  scripts: Record<string, string>;
}

export interface SubstrateStore {
  world: WorldState;
  vfs: Vfs;
  sandboxClient: SandboxClient | null;
  booted: boolean;
  preset: BootPreset;
  activeCrisis: CrisisId;
  /** Seed the player/link supplied; crisis worlds derive their own world seed. */
  rootSeed: number;
  /** True when booted from a deep link and nothing has been saved over yet. */
  readOnlySession: boolean;
  /** Selected vectors when the active run was forged; null for authored crises. */
  forgeVectors: CrisisId[] | null;
  revision: number;
  selectedRegionId: string | null;
  architectMessages: ArchitectMessage[];
  ledger: LedgerUiState;
  simlab: SimlabUiState;
  settings: UiSettings;
  hudPanels: Record<string, SubstrateHudPanel>;
  contextTelemetry: ContextTelemetry | null;
  pendingPatches: ArchitectPatch[];
  prefixCache: PrefixCacheState;
  /** Rolling telemetry, last 180 ticks. UI-only; never persisted. */
  history: TelemetrySample[];
  endingModalOpen: boolean;
  savedEmpire: SaveSummary | null;
  lastSavedAt: number | null;
  simSpeed: 0 | 1 | 5 | 20;
  workspace: 'command' | 'forensics' | 'simlab';
  tour: { open: boolean; step: number; auto: boolean };
  scriptErrors: string[];
  /** Bumped on hot-deploy; drives the topology shockwave animation. */
  deployPulse: number;
  detective: DetectiveState;
  deployHistory: DeploySnapshot[];
  /** Script the palette should focus in Monaco. */
  activeScriptPath: string | null;
  /** Command the palette should prefill in the terminal. */
  terminalPrefill: string | null;
  promptInspectorOpen: boolean;
  /** Incremented by the tour to ask the arena to compute the scalpel curve. */
  scalpelRequest: number;
  /** Adversarial decoy density for the next ablation run. */
  decoyDensity: 0 | 0.5 | 0.9;
  /** Reveals ground-truth calibration in the telemetry chart (off in Scratch). */
  forensicXray: boolean;
  /** 5-Act campaign progress, persisted with the save. */
  campaign: CampaignState;
  /** Unlocked Codex entry ids, persisted with the save. */
  codexUnlocked: string[];
  /** Latest per-script flamegraph rows from the sandbox worker. */
  scriptProfiles: FlamegraphRow[];
  /** Rolling ctx.log/SandboxLogEntry buffer. */
  scriptLogs: SandboxLogEntry[];

  boot(preset: BootPreset, crisisId?: CrisisId, options?: { persist?: boolean; seed?: number }): Promise<void>;
  tick(): Promise<void>;
  reloadScripts(source?: DeploySource, label?: string): Promise<void>;
  execAction(action: PlayerAction): Promise<boolean>;
  switchCrisis(crisisId: CrisisId): Promise<void>;
  loadSharedScript(script: { path: string; content: string }): Promise<void>;
  forgeRun(options: { seed: number; crisisId: CrisisId; targetTokens: number; vectors: ForgeVector[] }, persist?: boolean): Promise<void>;
  bootFromLink(link: DeepLinkState): Promise<void>;

  refreshSavedEmpire(): Promise<void>;
  resumeSaved(): Promise<boolean>;
  saveNow(): Promise<void>;
  exportSave(): Promise<string | null>;
  importSave(json: string): Promise<boolean>;
  wipeSave(): Promise<void>;

  provisionPod(regionId: string, tier: HardwareTier): Promise<string>;
  deployStarterModel(): Promise<string>;
  acceptBestSla(): Promise<string>;
  flushWorstAgent(): Promise<string>;
  leaseShellQuick(): Promise<string>;
  claimEnding(doctrine: Doctrine): Promise<boolean>;
  dismissEnding(): void;

  setSimSpeed(speed: 0 | 1 | 5 | 20): void;
  setWorkspace(workspace: 'command' | 'forensics' | 'simlab'): void;
  startTour(): void;
  closeTour(): void;
  setTourStep(step: number): void;
  setTourAuto(auto: boolean): void;
  bumpDeployPulse(): void;
  startDetective(): void;
  finishDetective(outcome: 'solved' | 'savant', equityGain?: number): void;
  dismissDetective(): void;
  setActiveScriptPath(path: string | null): void;
  setTerminalPrefill(command: string | null): void;
  setPromptInspectorOpen(open: boolean): void;
  requestScalpel(): void;
  recordDeploy(source: DeploySource, label?: string): void;
  rollbackTo(id: number): Promise<void>;
  setDecoyDensity(density: 0 | 0.5 | 0.9): void;
  setForensicXray(enabled: boolean): void;
  clearCampaignAct(input: ClearActInput): Promise<boolean>;
  clearScriptLogs(): void;

  selectRegion(id: string | null): void;
  openLedger(tokenOffset: number, logId?: string, tab?: 'ledger' | 'evidence' | 'wall'): void;
  closeLedger(): void;
  addArchitectMessage(message: ArchitectMessage): void;
  updateArchitectMessage(id: string, patch: Partial<ArchitectMessage>): void;
  setSettings(patch: Partial<UiSettings>): void;
  setSimlab(patch: Partial<SimlabUiState>): void;
  setHudPanel(id: string, panel: SubstrateHudPanel): void;
  setContextTelemetry(telemetry: ContextTelemetry | null): void;
  setPendingPatches(patches: ArchitectPatch[]): void;
  recordPrefixTurn(hash: string, usage: { promptTokens: number; cachedTokens: number }): void;
  writeScript(path: string, content: string): void;
  bumpRevision(): void;
}

const API_KEY_STORAGE = 'substrate.savant.apiKey';
const UI_PREFS_STORAGE = 'substrate.ui.prefs';

interface UiPrefs {
  theme: UiTheme;
  scanlines: boolean;
  reducedMotion: boolean;
}

const DEFAULT_UI_PREFS: UiPrefs = { theme: 'obsidian', scanlines: true, reducedMotion: false };

function loadUiPrefs(): UiPrefs {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_UI_PREFS;
    const raw = localStorage.getItem(UI_PREFS_STORAGE);
    if (raw === null) return DEFAULT_UI_PREFS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_UI_PREFS;
    const record = parsed as Record<string, unknown>;
    const theme =
      record['theme'] === 'amber' || record['theme'] === 'emerald' || record['theme'] === 'obsidian'
        ? record['theme']
        : 'obsidian';
    return {
      theme,
      scanlines: typeof record['scanlines'] === 'boolean' ? record['scanlines'] : true,
      reducedMotion: typeof record['reducedMotion'] === 'boolean' ? record['reducedMotion'] : false,
    };
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

function persistUiPrefs(prefs: UiPrefs): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(UI_PREFS_STORAGE, JSON.stringify(prefs));
  } catch {
    // Storage can be unavailable; preferences stay in memory.
  }
}

const persistence: Persistence = createPersistence();

function loadApiKey(): string {
  try {
    return typeof localStorage === 'undefined' ? '' : (localStorage.getItem(API_KEY_STORAGE) ?? '');
  } catch {
    return '';
  }
}

function persistApiKey(apiKey: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(API_KEY_STORAGE, apiKey);
  } catch {
    // Storage can be unavailable in private mode; the key stays in memory.
  }
}

function intro(preset: BootPreset): ArchitectMessage {
  return {
    id: `intro-${Date.now()}`,
    role: 'architect',
    content:
      preset === 'crisis'
        ? 'Crisis loaded. Net $/hr is decaying with no JS errors in the repo. I can read the full World Ledger - ask me to trace it, or open a buried citation yourself.'
        : 'Era I initialized. One home rig, two agents, a clean lineage. Build the empire before the grid notices you.',
  };
}

const EMPTY_SIMLAB: SimlabUiState = {
  running: false,
  progress: [],
  result: null,
  ablation: null,
  ablationRunning: false,
  error: null,
};

const EMPTY_LEDGER: LedgerUiState = { open: false, tokenOffset: 0, highlightLogId: null };

export const useSubstrate = create<SubstrateStore>()((set, get) => {
  const initialWorld = createCrisisWorld(2027, 'crisis-1-ghost-slippage');
  const initialVfs = vfsForPreset('crisis');
  let ticking = false;

  /** Adopt a save file: restore world, repo, ctx.db and progression. */
  async function adoptSave(save: SaveGame): Promise<void> {
    const vfs = createVfs(save.scripts);
    const sandboxClient = createSandboxClient(save.world, vfs.snapshot(), { db: save.db });
    const init = await sandboxClient.start();
    set({
      world: init.world,
      vfs,
      sandboxClient,
      booted: true,
      preset: save.preset,
      activeCrisis: save.activeCrisis as CrisisId,
      rootSeed: save.rootSeed ?? save.world.seed,
      readOnlySession: false,
      campaign: save.campaign ?? createCampaignState(),
      codexUnlocked: save.codex ?? [],
      revision: get().revision + 1,
      architectMessages: [
        {
          id: `resume-${Date.now()}`,
          role: 'architect',
          content: `Empire resumed at tick ${init.world.tick.toLocaleString('en-US')} · Era ${init.world.era.slice(-1)} · ${save.scripts ? Object.keys(save.scripts).length : 0} scripts restored.`,
        },
      ],
      ledger: { ...EMPTY_LEDGER },
      simlab: { ...EMPTY_SIMLAB },
      hudPanels: {},
      contextTelemetry: null,
      pendingPatches: [],
      endingModalOpen: init.world.ending !== null || init.world.era === 'era-5',
    });
  }

  return {
    world: initialWorld,
    vfs: initialVfs,
    sandboxClient: null,
    booted: false,
    preset: 'crisis',
    activeCrisis: 'crisis-1-ghost-slippage',
    rootSeed: 2027,
    readOnlySession: false,
    forgeVectors: null,
    revision: 0,
    selectedRegionId: null,
    architectMessages: [],
    ledger: { ...EMPTY_LEDGER },
    simlab: { ...EMPTY_SIMLAB },
    settings: {
      apiKey: loadApiKey(),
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
      ...loadUiPrefs(),
    },
    hudPanels: {},
    contextTelemetry: null,
    pendingPatches: [],
    prefixCache: { streak: 0, lastPrefixHash: null, promptTokens: 0, cachedTokens: 0 },
    history: [],
    endingModalOpen: false,
    savedEmpire: null,
    lastSavedAt: null,
    simSpeed: 1,
    workspace: 'command',
    tour: { open: false, step: 1, auto: false },
    scriptErrors: [],
    deployPulse: 0,
    detective: { active: false, startedAt: null, elapsedMs: null, outcome: null, equityGain: 0 },
    deployHistory: [],
    activeScriptPath: null,
    terminalPrefill: null,
    promptInspectorOpen: false,
    scalpelRequest: 0,
    decoyDensity: 0,
    forensicXray: true,
    campaign: createCampaignState(),
    codexUnlocked: [],
    scriptProfiles: [],
    scriptLogs: [],

    async boot(preset, crisisId, options) {
      const activeCrisis = crisisId ?? get().activeCrisis;
      const rootSeed = options?.seed ?? 2027;
      const world = preset === 'crisis' ? createCrisisWorld(rootSeed, activeCrisis) : createWorld(rootSeed, 'scratch');
      const vfs = vfsForPreset(preset === 'crisis' ? 'crisis' : 'scratch');
      const sandboxClient = createSandboxClient(world, vfs.snapshot());
      const init = await sandboxClient.start();
      set({
        world: init.world,
        vfs,
        sandboxClient,
        booted: true,
        preset,
        activeCrisis,
        rootSeed,
        readOnlySession: options?.persist === false,
        forgeVectors: null,
        revision: get().revision + 1,
        architectMessages: [intro(preset)],
        history: [],
        forensicXray: preset === 'crisis',
        ledger: { ...EMPTY_LEDGER },
        simlab: { ...EMPTY_SIMLAB },
        hudPanels: {},
        contextTelemetry: null,
        pendingPatches: [],
        endingModalOpen: false,
        scriptErrors: init.errors,
        tour: { open: false, step: 1, auto: false },
      });
      if (options?.persist !== false) await get().saveNow();
    },

    async tick() {
      if (ticking) return;
      const client = get().sandboxClient;
      if (!client) return;
      ticking = true;
      try {
        const result = await client.tick();
        const world = result.world;
        const endingDue = !get().endingModalOpen && (world.ending !== null || world.era === 'era-5');
        const agentCount = Math.max(1, world.agents.length);
        const sample: TelemetrySample = {
          tick: world.tick,
          capital: world.player.capital,
          netPerHour: world.player.netPerHour,
          gridTelemetry: world.audit.gridTelemetry,
          regulatoryKyc: world.audit.regulatoryKyc,
          corporateThreat: world.audit.corporateThreat,
          trueCalibration: world.agents.reduce((sum, agent) => sum + agent.trueCalibration, 0) / agentCount,
          selfConfidence: world.agents.reduce((sum, agent) => sum + agent.selfConfidence, 0) / agentCount,
          verifiedCalibration: (() => {
            const fresh = world.agents.filter(
              (agent) => agent.lastConsensus !== null && world.tick - agent.lastConsensus.tick <= 5,
            );
            if (fresh.length === 0) return null;
            return (
              fresh.reduce((sum, agent) => sum + (agent.lastConsensus?.lowerBound ?? 0), 0) / fresh.length
            );
          })(),
        };
        const campaign = get().campaign;
        const discovered = unlockedCodexIds({
          era: world.era,
          clearedActs: Object.keys(campaign.acts),
          rivalsSeen: Object.values(world.rivals)
            .filter((rival) => rival.revealed)
            .map((rival) => rival.id),
          doctrinesSeen: world.prestige.endingsSeen,
          darkClustersRevealed: Object.values(world.regions).filter(
            (region) => region.darkFiber && region.revealed,
          ).length,
          echoFragments: world.rivals['echo-0']?.echoFragments ?? 0,
        });
        const codexUnlocked = [...new Set([...get().codexUnlocked, ...discovered])];
        set({
          world,
          hudPanels: { ...get().hudPanels, ...result.hud },
          revision: get().revision + 1,
          scriptErrors: result.errors,
          scriptProfiles: result.profiles,
          scriptLogs: [...get().scriptLogs, ...result.logs].slice(-200),
          history: [...get().history, sample].slice(-180),
          codexUnlocked,
          ...(endingDue ? { endingModalOpen: true } : {}),
        });
        if (world.tick % 10 === 0 && !get().readOnlySession) void get().saveNow();
      } finally {
        ticking = false;
      }
    },

    async reloadScripts(source: DeploySource = 'manual', label?: string) {
      const { world, vfs, sandboxClient } = get();
      sandboxClient?.stop();
      const client = createSandboxClient(world, vfs.snapshot());
      const init = await client.start();
      set({ sandboxClient: client, world: init.world, scriptErrors: init.errors, readOnlySession: false, revision: get().revision + 1 });
      get().recordDeploy(source, label);
      await get().saveNow();
    },

    recordDeploy(source, label) {
      const scripts = get().vfs.snapshot();
      const previous = get().deployHistory;
      const snapshot: DeploySnapshot = {
        id: (previous[0]?.id ?? 0) + 1,
        tick: get().world.tick,
        label: label ?? source,
        source,
        scripts,
      };
      set({ deployHistory: [snapshot, ...previous].slice(0, 10) });
    },

    async rollbackTo(id) {
      const snapshot = get().deployHistory.find((entry) => entry.id === id);
      if (!snapshot) return;
      set({ vfs: createVfs(snapshot.scripts) });
      await get().reloadScripts('rollback', `rollback to #${id}`);
    },

    async execAction(action) {
      const client = get().sandboxClient;
      if (!client) return false;
      const result = await client.exec(action);
      set({ world: result.world, readOnlySession: false, revision: get().revision + 1 });
      return result.ok;
    },

    async switchCrisis(crisisId) {
      await get().boot('crisis', crisisId);
    },

    async loadSharedScript(script) {
      const { world, vfs, sandboxClient } = get();
      vfs.write(script.path, script.content, world.tick);
      sandboxClient?.stop();
      const client = createSandboxClient(world, vfs.snapshot());
      const init = await client.start();
      set({
        sandboxClient: client,
        world: init.world,
        scriptErrors: init.errors,
        activeScriptPath: script.path,
        // A shared script must not overwrite the local save until interaction.
        readOnlySession: true,
        revision: get().revision + 1,
      });
    },

    async bootFromLink(link) {
      if (link.kind === 'crisis' && link.crisisId) {
        await get().boot('crisis', link.crisisId, { persist: false, seed: link.seed });
      } else if (link.kind === 'forge' && link.forgeVectors && link.tokens !== undefined) {
        const primary = FORGE_VECTORS.find((vector) => link.forgeVectors?.includes(vector.id));
        await get().forgeRun(
          {
            seed: link.seed,
            crisisId: primary?.crisisId ?? 'crisis-1-ghost-slippage',
            targetTokens: link.tokens,
            vectors: link.forgeVectors,
          },
          false,
        );
      } else {
        return;
      }
      set({ readOnlySession: true });
    },

    async forgeRun(options, persist = true) {
      const world = createCrisisWorld(options.seed, options.crisisId);
      world.ledger.targetTokens = options.targetTokens;
      world.ledger.generatedTokens = 0;
      for (const vector of options.vectors) applyForgeVector(world, vector);
      const forgeVectors = options.vectors
        .map((vector) => FORGE_VECTORS.find((entry) => entry.id === vector)?.crisisId)
        .filter((id): id is CrisisId => id !== undefined);
      const vfs = vfsForPreset('crisis');
      const sandboxClient = createSandboxClient(world, vfs.snapshot());
      const init = await sandboxClient.start();
      set({
        world: init.world,
        vfs,
        sandboxClient,
        booted: true,
        preset: 'crisis',
        activeCrisis: options.crisisId,
        rootSeed: options.seed,
        readOnlySession: !persist,
        forgeVectors,
        revision: get().revision + 1,
        architectMessages: [
          {
            id: `forge-${Date.now()}`,
            role: 'architect',
            content: `Forged crisis · seed ${options.seed} · ${options.targetTokens.toLocaleString('en-US')} tokens · vectors: ${options.vectors.join(', ')}`,
          },
        ],
        ledger: { ...EMPTY_LEDGER },
        simlab: { ...EMPTY_SIMLAB },
        hudPanels: {},
        contextTelemetry: null,
        pendingPatches: [],
        endingModalOpen: false,
        scriptErrors: init.errors,
        tour: { open: false, step: 1, auto: false },
      });
      if (persist) await get().saveNow();
    },

    clearScriptLogs() {
      set({ scriptLogs: [] });
    },

    async refreshSavedEmpire() {
      const summaries = await persistence.list();
      set({ savedEmpire: summaries[0] ?? null });
    },

    async resumeSaved() {
      const save = await persistence.load();
      if (!save) return false;
      await adoptSave(save);
      return true;
    },

    async saveNow() {
      const { sandboxClient, preset, activeCrisis } = get();
      if (!sandboxClient) return;
      try {
        const snap = await sandboxClient.snapshot();
        await persistence.save({
          version: 1,
          savedAt: Date.now(),
          seed: snap.world.seed,
          tick: snap.world.tick,
          preset,
          activeCrisis,
          rootSeed: get().rootSeed,
          world: snap.world,
          // The store's VFS is the source of truth for /scripts/ (Monaco edits
          // it); the sandbox gets a rebuilt copy on deploy.
          scripts: get().vfs.snapshot(),
          db: snap.db,
          campaign: get().campaign,
          codex: get().codexUnlocked,
        });
        set({ lastSavedAt: Date.now(), savedEmpire: null });
      } catch {
        // Persistence must never break the game loop.
      }
    },

    async exportSave() {
      await get().saveNow();
      return persistence.exportJson();
    },

    async importSave(json) {
      try {
        const save = await persistence.importJson(json);
        await adoptSave(save);
        return true;
      } catch {
        return false;
      }
    },

    async wipeSave() {
      await persistence.wipe();
      set({ savedEmpire: null, lastSavedAt: null });
    },

    async provisionPod(regionId, tier) {
      const spec = HARDWARE_CATALOG[tier];
      const ok = await get().execAction({ type: 'provision-pod', regionId, tier });
      return ok
        ? `${spec.name} online in ${regionId}`
        : `provision failed · need $${spec.priceUsd.toLocaleString('en-US')}`;
    },

    async deployStarterModel() {
      const { world } = get();
      const spot = autoPlaceModel(world, 'local/nano-8b-q4');
      if (!spot) return 'no pod with 6GB free VRAM';
      const ok = await get().execAction({
        type: 'place-model',
        modelId: 'local/nano-8b-q4',
        regionId: spot.regionId,
        podId: spot.podId,
      });
      return ok ? `nano-8b deployed in ${spot.regionId}` : 'deploy failed';
    },

    async acceptBestSla() {
      const { world } = get();
      const contract = world.slas.find((c) => c.status === 'posted');
      if (!contract) return 'no posted SLA on the exchange';
      const spot = autoPlaceModel(world, contract.modelId);
      if (!spot) return 'no VRAM for the contract model';
      const ok = await get().execAction({
        type: 'place-model',
        modelId: contract.modelId,
        regionId: spot.regionId,
        podId: spot.podId,
        slaId: contract.id,
      });
      return ok ? `SLA ${contract.id} accepted · $${contract.rewardPerHour.toLocaleString('en-US')}/hr` : 'SLA accept failed';
    },

    async flushWorstAgent() {
      const { world } = get();
      const worst = [...world.agents].sort(
        (a, b) => reportedCalibration(a, world.tick) - reportedCalibration(b, world.tick),
      )[0];
      if (!worst) return 'no agents online';
      const ok = await get().execAction({ type: 'flush-context', agentId: worst.id });
      return ok ? `context flushed for ${worst.id}` : 'flush failed';
    },

    async leaseShellQuick() {
      const ok = await get().execAction({ type: 'lease-shell', jurisdiction: 'delaware' });
      return ok ? 'Delaware shell registered' : 'lease failed · need $18,000';
    },

    async claimEnding(doctrine) {
      const claimed = await get().execAction({ type: 'set-doctrine', doctrine });
      if (!claimed) return false;
      const priors = get().world.prestige.distilledPriors;
      const scripts = get().vfs.snapshot();
      const world = createWorld(2027, 'scratch');
      world.prestige.distilledPriors = priors;
      world.player.distPriors = priors;
      world.player.capital = Math.round(world.player.capital * (1 + priors * 0.15));
      world.player.equityPeak = world.player.capital;
      const vfs = createVfs(scripts);
      const client = createSandboxClient(world, vfs.snapshot());
      const init = await client.start();
      set({
        world: init.world,
        vfs,
        sandboxClient: client,
        booted: true,
        preset: 'scratch',
        revision: get().revision + 1,
        endingModalOpen: false,
        architectMessages: [
          {
            id: `prestige-${Date.now()}`,
            role: 'architect',
            content: `Doctrine claimed: ${doctrine}. Prestige reset complete · ${priors} Distilled Priors carried into Era I. Your /scripts repo survived.`,
          },
        ],
        ledger: { ...EMPTY_LEDGER },
        simlab: { ...EMPTY_SIMLAB },
        hudPanels: {},
        contextTelemetry: null,
        pendingPatches: [],
      });
      await get().saveNow();
      return true;
    },

    dismissEnding() {
      set({ endingModalOpen: false });
    },

    setSimSpeed(speed) {
      set({ simSpeed: speed });
    },
    setWorkspace(workspace) {
      set({ workspace });
    },
    startTour() {
      set({ tour: { open: true, step: 1, auto: false }, workspace: 'command' });
    },
    closeTour() {
      set({ tour: { ...get().tour, open: false } });
    },
    setTourStep(step) {
      // The guided tour has five steps (GuidedTour.TOUR_STEPS).
      set({ tour: { ...get().tour, step: Math.max(1, Math.min(5, step)) } });
    },
    setTourAuto(auto) {
      set({ tour: { ...get().tour, auto } });
    },
    bumpDeployPulse() {
      set({ deployPulse: get().deployPulse + 1 });
    },
    startDetective() {
      set({
        detective: { active: true, startedAt: Date.now(), elapsedMs: null, outcome: null, equityGain: 0 },
      });
    },
    finishDetective(outcome, equityGain = 0) {
      const detective = get().detective;
      if (!detective.active) return;
      set({
        detective: {
          ...detective,
          active: false,
          elapsedMs: detective.startedAt === null ? 0 : Date.now() - detective.startedAt,
          outcome,
          equityGain,
        },
      });
    },
    dismissDetective() {
      set({ detective: { active: false, startedAt: null, elapsedMs: null, outcome: null, equityGain: 0 } });
    },
    setActiveScriptPath(path) {
      set({ activeScriptPath: path });
    },
    setTerminalPrefill(command) {
      set({ terminalPrefill: command });
    },
    setPromptInspectorOpen(open) {
      set({ promptInspectorOpen: open });
    },
    requestScalpel() {
      set({ scalpelRequest: get().scalpelRequest + 1 });
    },
    setDecoyDensity(density) {
      set({ decoyDensity: density });
    },
    setForensicXray(enabled) {
      set({ forensicXray: enabled });
    },
    async clearCampaignAct(input) {      const previous = get().campaign;
      const { state, awarded, newlyCleared } = clearCampaignActState(previous, input);
      if (state === previous) return false;
      set({ campaign: state });
      if (newlyCleared && awarded > 0) {
        const act = CAMPAIGN_ACTS.find((entry) => entry.crisisId === input.crisisId);
        await get().execAction({
          type: 'grant-priors',
          amount: awarded,
          reason: `Act ${ACT_ROMAN[(act?.act ?? 1) - 1] ?? '?'} cleared`,
        });
      }
      return true;
    },

    selectRegion(id) {
      set({ selectedRegionId: id });
    },
    openLedger(tokenOffset, logId, tab) {
      set({
        ledger: {
          open: true,
          tokenOffset,
          highlightLogId: logId ?? null,
          ...(tab ? { tab } : {}),
        },
      });
    },
    closeLedger() {
      set({ ledger: { ...get().ledger, open: false } });
    },
    addArchitectMessage(message) {
      set({ architectMessages: [...get().architectMessages, message] });
    },
    updateArchitectMessage(id, patch) {
      set({
        architectMessages: get().architectMessages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      });
    },
    setSettings(patch) {
      const settings = { ...get().settings, ...patch };
      if (patch.apiKey !== undefined) persistApiKey(patch.apiKey);
      if (patch.theme !== undefined || patch.scanlines !== undefined || patch.reducedMotion !== undefined) {
        persistUiPrefs({
          theme: settings.theme,
          scanlines: settings.scanlines,
          reducedMotion: settings.reducedMotion,
        });
      }
      set({ settings });
    },
    setSimlab(patch) {
      set({ simlab: { ...get().simlab, ...patch } });
    },
    setHudPanel(id, panel) {
      set({ hudPanels: { ...get().hudPanels, [id]: panel } });
    },
    setContextTelemetry(telemetry) {
      set({ contextTelemetry: telemetry });
    },
    setPendingPatches(patches) {
      set({ pendingPatches: patches });
    },
    recordPrefixTurn(hash, usage) {
      const previous = get().prefixCache;
      set({
        prefixCache: {
          streak: previous.lastPrefixHash === hash ? previous.streak + 1 : 1,
          lastPrefixHash: hash,
          promptTokens: usage.promptTokens,
          cachedTokens: usage.cachedTokens,
        },
      });
    },
    writeScript(path, content) {
      get().vfs.write(path, content, get().world.tick);
      set({ readOnlySession: false, revision: get().revision + 1 });
    },
    bumpRevision() {
      set({ revision: get().revision + 1 });
    },
  };
});
