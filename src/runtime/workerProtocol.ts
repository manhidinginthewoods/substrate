/**
 * Sandbox worker protocol.
 *
 * Every request carries a monotonic id; every response echoes it. The world
 * crosses the boundary as plain JSON (structured clone), which is why the
 * engine keeps all state serializable.
 */

import type { PlayerAction, WorldState } from '../engine/types';
import type { SandboxLogEntry, SandboxResult } from './sandbox';
import type { FlamegraphRow } from './profiler';

export type HudEntries = Array<[string, SubstrateHudPanel]>;

export interface SandboxInitRequest {
  type: 'init';
  id: number;
  world: WorldState;
  scripts: Record<string, string>;
  db?: Record<string, string>;
}

export interface SandboxRunRequest {
  type: 'run';
  id: number;
}

export interface SandboxTickRequest {
  type: 'tick';
  id: number;
}

export interface SandboxExecRequest {
  type: 'exec';
  id: number;
  action: PlayerAction;
}

export interface SandboxStopRequest {
  type: 'stop';
  id: number;
}

export interface SandboxSnapshotRequest {
  type: 'snapshot';
  id: number;
}

export type SandboxRequest =
  | SandboxInitRequest
  | SandboxRunRequest
  | SandboxTickRequest
  | SandboxExecRequest
  | SandboxStopRequest
  | SandboxSnapshotRequest;

export interface SandboxReadyResponse {
  type: 'ready';
  id: number;
  scripts: string[];
}

export interface SandboxRunResponse {
  type: 'run-result';
  id: number;
  world: WorldState;
  result: SandboxResult;
}

export interface SandboxTickResponse {
  type: 'tick-result';
  id: number;
  world: WorldState;
  logs: SandboxLogEntry[];
  errors: string[];
  hud: HudEntries;
  profiles: FlamegraphRow[];
}

export interface SandboxExecResponse {
  type: 'exec-result';
  id: number;
  ok: boolean;
  world: WorldState;
}

export interface SandboxErrorResponse {
  type: 'error';
  id: number;
  message: string;
}

export interface SandboxSnapshotResponse {
  type: 'snapshot-result';
  id: number;
  world: WorldState;
  db: Record<string, string>;
  scripts: Record<string, string>;
}

export type SandboxResponse =
  | SandboxReadyResponse
  | SandboxRunResponse
  | SandboxTickResponse
  | SandboxExecResponse
  | SandboxErrorResponse
  | SandboxSnapshotResponse;
