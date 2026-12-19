/**
 * Architect directive pipeline for the UI.
 *
 * With a BYOK key: build the 4-block prefix-cached prompt from the real
 * crisis bundle, stream a structured Savant response, then expose its patch
 * set for verification/deployment.
 *
 * Without a key: stream the pre-baked Crisis 1 replay so the console is fully
 * usable at zero-key (the replay's patches are the same executable answers the
 * CLI and tests verify).
 */

import { useSubstrate } from './store';
import { hashString } from '../engine/prng';
import { buildCrisisBundle } from '../architect/dossiers';
import { assembleArchitectPrompt } from '../architect/promptAssembly';
import { createSubqClient } from '../architect/subqClient';
import { endpointConfigFor } from './endpoint';
import { applyPatches, parseArchitectResponse, verifyInSimlab } from '../architect/patchEngine';
import { listReplays, replayTelemetry } from '../architect/replays';
import { ARCHITECT_RESPONSE_SCHEMA, computeTurnCost } from '../architect/types';
import type { ArchitectPatch } from '../architect/types';
import sdkDts from '../runtime/sdk.d.ts?raw';

let messageSeq = 0;

function messageId(prefix: string): string {
  messageSeq += 1;
  return `${prefix}-${messageSeq}`;
}

interface ArchitectTurn {
  role: 'player' | 'architect';
  content: string;
}

// Session history lives in Block 4 (dynamic tail) so Blocks 1-3 stay identical.
let historySession = '';
let architectHistory: ArchitectTurn[] = [];

function syncArchitectHistory(seed: number, activeCrisis: string): void {
  const key = `${seed}:${activeCrisis}`;
  if (key === historySession) return;
  historySession = key;
  architectHistory = [];
}

export function getArchitectHistory(): ReadonlyArray<ArchitectTurn> {
  return architectHistory;
}

function addSystem(content: string): void {
  useSubstrate.getState().addArchitectMessage({
    id: messageId('sys'),
    role: 'system',
    content,
  });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Progressive display of a pre-baked answer (18ms per 24-char chunk). */
async function streamText(id: string, text: string): Promise<void> {
  const chunks = text.match(/[\s\S]{1,24}/g) ?? [];
  for (const chunk of chunks) {
    const message = useSubstrate.getState().architectMessages.find((m) => m.id === id);
    if (!message) return;
    useSubstrate.getState().updateArchitectMessage(id, { content: message.content + chunk });
    await sleep(18);
  }
}

async function runReplay(id: string): Promise<void> {
  const crisis = useSubstrate.getState().activeCrisis;
  syncArchitectHistory(useSubstrate.getState().world.seed, crisis);
  const replay = listReplays().find((r) => r.crisisId === crisis);
  if (!replay) {
    useSubstrate.getState().updateArchitectMessage(id, {
      content: `No pre-baked replay exists for ${crisis}. Add a SubQ API key in Settings to run this crisis live.`,
      streaming: false,
    });
    return;
  }
  useSubstrate.getState().updateArchitectMessage(id, {
    content: `[REPLAY MODE · NO API KEY] streaming the pre-baked Savant answer for ${crisis}.\n\n`,
  });
  await streamText(id, replay.response.executive_summary);
  useSubstrate.getState().updateArchitectMessage(id, {
    hops: replay.response.forensic_trace,
    patches: replay.response.patches,
    streaming: false,
  });
  useSubstrate.getState().setPendingPatches(replay.response.patches);
  const telemetry = replayTelemetry(replay);
  useSubstrate.getState().setContextTelemetry({
    promptTokens: telemetry.promptTokens,
    cachedTokens: telemetry.cachedTokens,
    completionTokens: telemetry.outputTokens,
    costUsd: telemetry.costUsd,
    ttftMs: telemetry.ttftEstimateMs,
  });
  useSubstrate.getState().recordPrefixTurn(hashString(`replay:${replay.id}`).toString(16), {
    promptTokens: telemetry.promptTokens,
    cachedTokens: telemetry.cachedTokens,
  });
}

/** Pull executive_summary out of a partially streamed JSON buffer. */
export function extractExecutiveSummary(buffer: string): string | null {
  const key = '"executive_summary"';
  const keyAt = buffer.indexOf(key);
  if (keyAt < 0) return null;
  const colon = buffer.indexOf(':', keyAt + key.length);
  if (colon < 0) return null;
  const quote = buffer.indexOf('"', colon);
  if (quote < 0) return null;
  let out = '';
  let escaped = false;
  for (let i = quote + 1; i < buffer.length; i += 1) {
    const ch = buffer[i];
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') return out;
    out += ch;
  }
  return out; // partial value
}

async function runLive(id: string, directive: string): Promise<void> {
  const store = useSubstrate.getState();
  const { settings, world, activeCrisis } = store;
  syncArchitectHistory(world.seed, activeCrisis);
  const bundle = await buildCrisisBundle({
    seed: world.seed,
    crisisId: activeCrisis,
    targetTokens: Math.max(50_000, world.ledger.targetTokens || 1_842_610),
  });

  const ledger = await assembleArchitectPrompt({
    worldSeed: world.seed,
    ledger: bundle.ledger,
    vfs: store.vfs,
    directive,
    history: getArchitectHistory(),
    sdkContract: sdkDts,
  });

  const endpointModel = endpointConfigFor(settings);
  const client = createSubqClient({
    apiKey: settings.apiKey,
    ...endpointModel,
    sessionId: `substrate-ui-${world.seed}`,
  });
  client.preflight(ledger.stats().promptTokens, 24_000);
  const prefixHash = hashString(ledger.blocks.slice(0, 3).map((block) => block.content).join('\u0000'));

  let buffer = '';
  const completion = await client.stream(
    {
      messages: ledger.build(),
      jsonSchema: ARCHITECT_RESPONSE_SCHEMA,
      maxTokens: 24_000,
      promptCacheKey: ledger.cacheKey,
    },
    (delta) => {
      buffer += delta;
      const summary = extractExecutiveSummary(buffer);
      useSubstrate
        .getState()
        .updateArchitectMessage(id, { content: summary ?? buffer.slice(-160) });
    },
  );

  let response = parseArchitectResponse(completion.content);
  let usage = completion.usage;
  let repaired = false;

  // One automatic repair turn when the patch set does not compile.
  const firstApply = applyPatches(store.vfs, response.patches);
  if (!firstApply.ok) {
    const tail = ledger.blocks.find((block) => block.id === 'block3')?.content ?? '';
    ledger.setDynamicTail(
      [
        tail,
        '',
        'THE PREVIOUS PATCH SET FAILED TO COMPILE. RETURN A CORRECTED ArchitectResponse.',
        'DIAGNOSTICS:',
        ...firstApply.errors.slice(0, 24),
      ].join('\n'),
    );
    const repairTurn = await client.complete({
      messages: ledger.build(),
      jsonSchema: ARCHITECT_RESPONSE_SCHEMA,
      maxTokens: 24_000,
      promptCacheKey: ledger.cacheKey,
    });
    response = parseArchitectResponse(repairTurn.content);
    repaired = true;
    usage = {
      prompt_tokens: usage.prompt_tokens + repairTurn.usage.prompt_tokens,
      completion_tokens: usage.completion_tokens + repairTurn.usage.completion_tokens,
      prompt_tokens_details: {
        cached_tokens:
          (usage.prompt_tokens_details?.cached_tokens ?? 0) +
          (repairTurn.usage.prompt_tokens_details?.cached_tokens ?? 0),
      },
    };
  }

  useSubstrate.getState().updateArchitectMessage(id, {
    content: `${repaired ? '[AUTO-REPAIRED] ' : ''}${response.executive_summary}`,
    hops: response.forensic_trace,
    patches: response.patches,
    streaming: false,
  });
  useSubstrate.getState().setPendingPatches(response.patches);
  useSubstrate.getState().setContextTelemetry({
    promptTokens: usage.prompt_tokens,
    cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
    completionTokens: usage.completion_tokens,
    costUsd: computeTurnCost(usage),
    ttftMs: completion.ttftMs,
  });
  useSubstrate.getState().recordPrefixTurn(prefixHash.toString(16), {
    promptTokens: usage.prompt_tokens,
    cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
  });
}

/** Send a directive to the Chief Architect (live API or zero-key replay). */
export async function sendDirective(text: string): Promise<void> {
  const directive = text.trim();
  if (directive.length === 0) return;
  const store = useSubstrate.getState();
  store.addArchitectMessage({ id: messageId('player'), role: 'player', content: directive });
  architectHistory.push({ role: 'player', content: directive });
  const id = messageId('arch');
  store.addArchitectMessage({ id, role: 'architect', content: '', streaming: true });

  if (store.settings.apiKey.trim().length === 0) {
    await runReplay(id);
  } else {
    try {
      await runLive(id, directive);
    } catch (error) {
      useSubstrate.getState().updateArchitectMessage(id, {
        content: `[live Savant call failed] ${error instanceof Error ? error.message : String(error)}`,
        streaming: false,
      });
    }
  }

  const finalMessage = useSubstrate.getState().architectMessages.find((message) => message.id === id);
  if (finalMessage && finalMessage.streaming !== true) {
    architectHistory.push({ role: 'architect', content: finalMessage.content });
    if (architectHistory.length > 40) architectHistory = architectHistory.slice(-40);
  }
}

/** Compile the pending patches, then race them in the 200x Sim-Lab. */
export async function verifyPatches(patches: ArchitectPatch[]): Promise<void> {
  const store = useSubstrate.getState();
  if (patches.length === 0) {
    addSystem('No patches to verify.');
    return;
  }
  const baseline = store.vfs.snapshot();
  const applied = applyPatches(store.vfs, patches);
  if (!applied.ok) {
    addSystem(`Compile failed before Sim-Lab:\n${applied.errors.join('\n')}`);
    return;
  }
  store.setSimlab({ running: true, error: null });
  try {
    const gate = await verifyInSimlab(store.world, baseline, applied.vfs.snapshot(), 240);
    useSubstrate.getState().setSimlab({
      running: false,
      result: {
        baseline: gate.baseline,
        candidate: gate.candidate,
        winner: gate.equityGain > 0 ? 'candidate' : gate.equityGain < 0 ? 'baseline' : 'tie',
        equityGain: gate.equityGain,
      },
    });
    addSystem(
      gate.pass
        ? `Sim-Lab GREEN · equity +${gate.equityGain.toFixed(0)} · safe to deploy.`
        : `Sim-Lab RED · ${gate.reason}`,
    );
    if (gate.pass) {
      const detectiveActive = useSubstrate.getState().detective.active;
      await useSubstrate.getState().clearCampaignAct({
        crisisId: useSubstrate.getState().activeCrisis,
        equityGain: gate.equityGain,
        peakHeat: gate.candidate.peakHeat,
        mode: detectiveActive ? 'detective' : 'architect',
        tick: useSubstrate.getState().world.tick,
      });
      const detective = useSubstrate.getState().detective;
      if (detective.active) useSubstrate.getState().finishDetective('solved', gate.equityGain);
    }
  } catch (error) {
    useSubstrate.getState().setSimlab({ running: false, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Write the patches into the virtual repo and restart the sandbox. */
export async function deployPatches(patches: ArchitectPatch[]): Promise<void> {
  const store = useSubstrate.getState();
  let written = 0;
  for (const patch of patches) {
    if (patch.action === 'delete') {
      if (store.vfs.delete(patch.path)) written += 1;
    } else if (patch.content !== undefined) {
      store.vfs.write(patch.path, patch.content, store.world.tick);
      written += 1;
    }
  }
  store.bumpRevision();
  await store.reloadScripts('architect', 'savant patch deploy');
  useSubstrate.getState().bumpDeployPulse();
  addSystem(`Deployed ${written} patch(es) to /scripts. Sandbox restarted.`);
}
