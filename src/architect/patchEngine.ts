/**
 * Architect patch engine.
 *
 * Turns a Savant ArchitectResponse into a verified repo change:
 *
 *   strict parse -> validate -> apply to a cloned VFS -> compile every script
 *   -> optional auto-repair loop -> Sim-Lab improvement gate.
 *
 * Nothing here mutates the caller's VFS or world: patches are applied to a
 * clone and the Sim-Lab runs on deep-cloned worlds (see simlabRunner).
 */

import { compileScript } from '../runtime/compiler';
import { createVfs } from '../runtime/vfs';
import { runScriptedWorld } from '../runtime/simlabRunner';
import type { Vfs } from '../runtime/vfs';
import type { ScriptedRunResult } from '../runtime/simlabRunner';
import type { WorldState } from '../engine/types';
import type { ArchitectPatch, ArchitectResponse } from './types';

export interface ResponseValidation {
  ok: boolean;
  errors: string[];
}

const PATCH_ACTIONS: ReadonlySet<string> = new Set(['create', 'replace', 'delete']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typeName(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function expectString(value: unknown, label: string, errors: string[]): void {
  if (typeof value !== 'string') {
    errors.push(`${label} must be a string (got ${typeName(value)})`);
  }
}

function expectInteger(value: unknown, label: string, errors: string[]): void {
  if (!Number.isInteger(value)) {
    errors.push(`${label} must be an integer (got ${typeName(value)})`);
  }
}

function validateHop(value: unknown, index: number, errors: string[]): void {
  const label = `forensic_trace[${index}]`;
  if (!isRecord(value)) {
    errors.push(`${label} must be an object (got ${typeName(value)})`);
    return;
  }
  expectInteger(value['hop'], `${label}.hop`, errors);
  expectString(value['log_id'], `${label}.log_id`, errors);
  expectInteger(value['token_offset_approx'], `${label}.token_offset_approx`, errors);
  expectString(value['source_stream'], `${label}.source_stream`, errors);
  expectString(value['finding'], `${label}.finding`, errors);
}

function validatePatch(value: unknown, index: number, errors: string[]): void {
  const label = `patches[${index}]`;
  if (!isRecord(value)) {
    errors.push(`${label} must be an object (got ${typeName(value)})`);
    return;
  }

  const path = value['path'];
  if (typeof path !== 'string') {
    errors.push(`${label}.path must be a string (got ${typeName(path)})`);
  } else if (!path.startsWith('/scripts/') || !path.endsWith('.ts')) {
    errors.push(`${label}.path must start with "/scripts/" and end with ".ts" (got "${path}")`);
  }

  const action = value['action'];
  if (typeof action !== 'string' || !PATCH_ACTIONS.has(action)) {
    errors.push(`${label}.action must be one of create, replace, delete (got ${typeName(action)})`);
  }

  expectString(value['rationale'], `${label}.rationale`, errors);

  if ((action === 'create' || action === 'replace') && typeof value['content'] !== 'string') {
    errors.push(`${label}.content is required for ${action} patches`);
  }
}

/** Strictly validate an unknown value against the ArchitectResponse shape. */
export function validateArchitectResponse(value: unknown): ResponseValidation {
  const errors: string[] = [];

  if (!isRecord(value)) {
    return { ok: false, errors: [`response must be a JSON object (got ${typeName(value)})`] };
  }

  expectString(value['executive_summary'], 'executive_summary', errors);

  const trace = value['forensic_trace'];
  if (!Array.isArray(trace)) {
    errors.push(`forensic_trace must be an array (got ${typeName(trace)})`);
  } else {
    trace.forEach((hop, index) => validateHop(hop, index, errors));
  }

  expectString(value['root_cause'], 'root_cause', errors);

  const patches = value['patches'];
  if (!Array.isArray(patches)) {
    errors.push(`patches must be an array (got ${typeName(patches)})`);
  } else {
    patches.forEach((patch, index) => validatePatch(patch, index, errors));
  }

  const impact = value['expected_simlab_impact'];
  if (!isRecord(impact)) {
    errors.push(`expected_simlab_impact must be an object (got ${typeName(impact)})`);
  } else {
    expectString(impact['pnl_direction'], 'expected_simlab_impact.pnl_direction', errors);
    expectString(impact['heat_direction'], 'expected_simlab_impact.heat_direction', errors);
    expectString(impact['risk_notes'], 'expected_simlab_impact.risk_notes', errors);
  }

  return { ok: errors.length === 0, errors };
}

/** Parse raw model output. Throws on malformed JSON or an invalid shape. */
export function parseArchitectResponse(raw: string): ArchitectResponse {
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`invalid architect response JSON: ${detail}`);
  }

  const validation = validateArchitectResponse(value);
  if (!validation.ok) {
    throw new Error(`invalid architect response: ${validation.errors.join('; ')}`);
  }
  return value as ArchitectResponse;
}

export interface PatchApplyResult {
  ok: boolean;
  applied: ArchitectPatch[];
  errors: string[];
  vfs: Vfs;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Apply patches to a clone of `vfs`, then compile every .ts file in the result.
 * The patched VFS is always returned - even when compilation fails - so a
 * repair loop can inspect exactly what the model produced.
 */
export function applyPatches(vfs: Vfs, patches: ArchitectPatch[]): PatchApplyResult {
  const patched = createVfs(vfs.snapshot());
  const applied: ArchitectPatch[] = [];
  const errors: string[] = [];

  patches.forEach((patch, index) => {
    const label = `patches[${index}] (${patch.path})`;
    try {
      if (patch.action === 'delete') {
        if (!patched.delete(patch.path)) {
          errors.push(`${label}: cannot delete a file that does not exist`);
          return;
        }
      } else {
        if (typeof patch.content !== 'string') {
          errors.push(`${label}: content is required for ${patch.action}`);
          return;
        }
        patched.write(patch.path, patch.content);
      }
      applied.push(patch);
    } catch (error) {
      errors.push(`${label}: ${errorMessage(error)}`);
    }
  });

  for (const path of patched.list('/scripts/')) {
    if (!path.endsWith('.ts')) continue;
    const source = patched.read(path) ?? '';
    const compiled = compileScript(source, path);
    for (const diagnostic of compiled.diagnostics) {
      errors.push(`${path}:${diagnostic.line}:${diagnostic.column} ${diagnostic.message}`);
    }
  }

  return { ok: errors.length === 0, applied, errors, vfs: patched };
}

export interface RepairContext {
  attempt: number;
  errors: string[];
  previous: ArchitectResponse;
}

export type RepairFn = (context: RepairContext) => Promise<ArchitectResponse>;

export interface RepairResult {
  result: PatchApplyResult;
  response: ArchitectResponse;
  attempts: number;
  repaired: boolean;
}

function applyResponse(vfs: Vfs, response: ArchitectResponse): PatchApplyResult {
  const validation = validateArchitectResponse(response);
  if (!validation.ok) {
    return {
      ok: false,
      applied: [],
      errors: validation.errors,
      vfs: createVfs(vfs.snapshot()),
    };
  }
  return applyPatches(vfs, response.patches);
}

/**
 * Apply `response`; while the result is not ok, ask `repair` for a corrected
 * response and try again, up to `maxAttempts` total applications.
 */
export async function repairAndApply(
  vfs: Vfs,
  response: ArchitectResponse,
  repair: RepairFn,
  maxAttempts = 3,
): Promise<RepairResult> {
  const limit = Math.max(1, maxAttempts);
  let current = response;
  let result = applyResponse(vfs, current);
  let attempts = 1;

  while (!result.ok && attempts < limit) {
    current = await repair({ attempt: attempts, errors: [...result.errors], previous: current });
    result = applyResponse(vfs, current);
    attempts += 1;
  }

  return { result, response: current, attempts, repaired: result.ok && attempts > 1 };
}

export interface SimlabGateResult {
  pass: boolean;
  baseline: ScriptedRunResult;
  candidate: ScriptedRunResult;
  equityGain: number;
  reason: string;
}

function signedUsd(value: number): string {
  const sign = value >= 0 ? '+' : '-';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

/**
 * Sim-Lab gate: the candidate must run clean and strictly beat the baseline
 * on final equity. Both runs use the same world and tick count.
 */
export async function verifyInSimlab(
  world: WorldState,
  baselineScripts: Record<string, string>,
  candidateScripts: Record<string, string>,
  ticks = 240,
): Promise<SimlabGateResult> {
  const baseline = await runScriptedWorld(world, baselineScripts, ticks, 'baseline');
  const candidate = await runScriptedWorld(world, candidateScripts, ticks, 'candidate');
  const equityGain = candidate.finalEquity - baseline.finalEquity;
  const delta = signedUsd(equityGain);

  if (candidate.scriptErrors.length > 0) {
    const first = candidate.scriptErrors[0] ?? 'unknown error';
    return {
      pass: false,
      baseline,
      candidate,
      equityGain,
      reason: `candidate scripts failed with ${candidate.scriptErrors.length} error(s) (${first}); equity delta ${delta}`,
    };
  }

  if (equityGain > 0) {
    return {
      pass: true,
      baseline,
      candidate,
      equityGain,
      reason: `candidate beat baseline by ${delta} in equity over ${ticks} ticks`,
    };
  }

  return {
    pass: false,
    baseline,
    candidate,
    equityGain,
    reason: `candidate did not beat baseline: equity delta ${delta} over ${ticks} ticks`,
  };
}
