/**
 * Deterministic reactive event bus used by the SUBSTRATE script sandbox
 * (`ctx.events`).
 *
 * Guarantees:
 * - handlers for an event run in registration order;
 * - `emit` snapshots the listener list, so mutations made while dispatching
 *   do not affect that dispatch;
 * - async handlers are awaited one at a time, so ordering is deterministic;
 * - `once` handlers are removed before they are invoked, even if they throw;
 * - handler failures are isolated through `onError`, or collected so that
 *   every handler still runs before `emit` rejects with the first error.
 */

export type EventHandler = (payload: unknown) => void | Promise<void>;

export interface EventBus {
  on(event: string, handler: EventHandler): () => void;
  once(event: string, handler: EventHandler): () => void;
  off(event: string, handler: EventHandler): void;
  emit(event: string, payload?: unknown): Promise<void>;
  listenerCount(event: string): number;
  clear(): void;
}

interface Listener {
  readonly handler: EventHandler;
  readonly once: boolean;
}

export function createEventBus(
  onError?: (error: unknown, event: string) => void,
): EventBus {
  const listeners = new Map<string, Listener[]>();

  function removeEntry(event: string, entry: Listener): void {
    const list = listeners.get(event);
    if (list === undefined) return;
    const index = list.indexOf(entry);
    if (index === -1) return;
    list.splice(index, 1);
    if (list.length === 0) listeners.delete(event);
  }

  function add(event: string, handler: EventHandler, once: boolean): () => void {
    const entry: Listener = { handler, once };
    let list = listeners.get(event);
    if (list === undefined) {
      list = [];
      listeners.set(event, list);
    }
    list.push(entry);

    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      removeEntry(event, entry);
    };
  }

  return {
    on(event, handler) {
      return add(event, handler, false);
    },

    once(event, handler) {
      return add(event, handler, true);
    },

    off(event, handler) {
      const list = listeners.get(event);
      if (list === undefined) return;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i].handler === handler) list.splice(i, 1);
      }
      if (list.length === 0) listeners.delete(event);
    },

    async emit(event, payload) {
      const list = listeners.get(event);
      if (list === undefined || list.length === 0) return;

      const snapshot = [...list];
      let firstError: unknown;
      let failed = false;

      for (const entry of snapshot) {
        // `once` is consumed before invocation so re-entrant emits and thrown
        // handlers can never fire it twice.
        if (entry.once) removeEntry(event, entry);
        try {
          await entry.handler(payload);
        } catch (error) {
          if (onError !== undefined) {
            onError(error, event);
          } else if (!failed) {
            failed = true;
            firstError = error;
          }
        }
      }

      if (failed) throw firstError;
    },

    listenerCount(event) {
      return listeners.get(event)?.length ?? 0;
    },

    clear() {
      listeners.clear();
    },
  };
}
