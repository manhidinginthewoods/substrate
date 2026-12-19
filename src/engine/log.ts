/**
 * Bounded operational event log. Every engine system reports through here;
 * the full multi-million-token World Ledger is generated deterministically
 * from the same seed by `haystack.ts` (Phase 3).
 */

import type { LedgerEvent, Severity, StreamName, WorldState } from './types';

export const EVENT_LIMIT = 600;

export function pushEvent(
  state: WorldState,
  stream: StreamName,
  severity: Severity,
  message: string,
  refs: string[] = [],
): LedgerEvent {
  state.eventSeq += 1;
  const event: LedgerEvent = {
    seq: state.eventSeq,
    tick: state.tick,
    stream,
    severity,
    message,
    refs,
  };
  state.events.push(event);
  if (state.events.length > EVENT_LIMIT) state.events.splice(0, state.events.length - EVENT_LIMIT);
  return event;
}
