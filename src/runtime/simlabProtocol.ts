/** Sim-Lab worker protocol shared by the worker entry and the UI transport. */

import type { AblationOptions, AblationResult } from '../engine/ablation';
import type { CrisisId, LedgerOptions, WorldLedger } from '../engine/haystack';
import type { ScriptedRaceRequest, ScriptedRaceResult, SimlabProgress } from './simlabRunner';

export interface SimlabRaceRequest {
  type: 'race';
  request: ScriptedRaceRequest;
}

export interface SimlabAblationRequest {
  type: 'ablation';
  options: AblationOptions;
}

export interface SimlabCancel {
  type: 'cancel';
}

export interface SimlabLedgerRequest {
  type: 'ledger';
  options: LedgerOptions;
  /** When present, the worker forges a composite multi-vector chain. */
  forgeVectors?: CrisisId[];
}

export type SimlabWorkerRequest = SimlabRaceRequest | SimlabAblationRequest | SimlabLedgerRequest | SimlabCancel;

export interface SimlabProgressMessage {
  type: 'progress';
  progress: SimlabProgress;
}

export interface SimlabRaceResultMessage {
  type: 'race-result';
  result: ScriptedRaceResult;
}

export interface SimlabAblationResultMessage {
  type: 'ablation-result';
  result: AblationResult;
}

export interface SimlabLedgerResultMessage {
  type: 'ledger-result';
  ledger: WorldLedger;
}

export interface SimlabCancelledMessage {
  type: 'cancelled';
}

export interface SimlabErrorMessage {
  type: 'error';
  message: string;
}

export type SimlabWorkerResponse =
  | SimlabProgressMessage
  | SimlabRaceResultMessage
  | SimlabAblationResultMessage
  | SimlabLedgerResultMessage
  | SimlabCancelledMessage
  | SimlabErrorMessage;
