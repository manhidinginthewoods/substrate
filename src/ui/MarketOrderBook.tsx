/**
 * L2 order book with a real price ladder, size bars, spread/mid readout and
 * the short-lived alpha decay meter. Re-renders on every store revision so
 * script-driven ticks are visible immediately.
 */

import { useState } from 'react';
import { clamp } from './format';
import { findLowestHeatRoute } from '../engine/audit';
import { useSubstrate } from './store';
import type { TradeSide } from '../engine/types';

const DEFAULT_INSTRUMENT = 'PRED:AETHERIS_Q3_RELEASE';
const LEVELS = 8;
const ALPHA_FULL = 0.08;

/** Walk the ladder to estimate average fill slippage, in bps. */
export function estimateSlippageBps(
  levels: Array<{ price: number; size: number }>,
  qty: number,
  mid: number,
): number {
  if (qty <= 0 || mid <= 0) return 0;
  let remaining = qty;
  let notional = 0;
  let filled = 0;
  for (const level of levels) {
    const take = Math.min(remaining, level.size);
    notional += take * level.price;
    filled += take;
    remaining -= take;
    if (remaining <= 0) break;
  }
  if (filled <= 0) return 0;
  return ((notional / filled - mid) / mid) * 10_000;
}

function fmtPrice(value: number): string {
  if (Math.abs(value) >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return value.toFixed(2);
}

function BookRow({
  price,
  size,
  maxSize,
  side,
}: {
  price: number;
  size: number;
  maxSize: number;
  side: 'bid' | 'ask';
}) {
  const width = maxSize > 0 ? (clamp(size / maxSize, 0, 1) * 100).toFixed(1) : '0.0';
  const tone = side === 'ask' ? 'text-crimson' : 'text-emerald';
  const bar = side === 'ask' ? 'bg-crimson/15' : 'bg-emerald/15';
  return (
    <div className="relative flex items-center justify-between px-2 py-[1px] font-mono text-[10.5px]">
      <span
        className={`absolute inset-y-0 ${side === 'ask' ? 'left-0' : 'right-0'} ${bar}`}
        style={{ width: `${width}%` }}
      />
      <span className={`relative ${tone}`}>{fmtPrice(price)}</span>
      <span className="relative text-slate-400">{size.toFixed(2)}</span>
    </div>
  );
}

export function MarketOrderBook() {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const execAction = useSubstrate((s) => s.execAction);
  const [instrumentId, setInstrumentId] = useState(DEFAULT_INSTRUMENT);
  const [side, setSide] = useState<TradeSide>('buy');
  const [qtyText, setQtyText] = useState('1');
  const [jitter, setJitter] = useState(true);
  const [proxy, setProxy] = useState(false);
  const [ticketStatus, setTicketStatus] = useState<string | null>(null);

  const instruments = Object.values(world.instruments);
  const instrument = world.instruments[instrumentId] ?? world.instruments[DEFAULT_INSTRUMENT];
  const book = world.books[instrumentId];
  const kestrel = world.rivals.kestrel;
  const asks = book ? book.asks.slice(0, LEVELS).reverse() : [];
  const bids = book ? book.bids.slice(0, LEVELS) : [];
  const maxSize = Math.max(1, ...asks.map((level) => level.size), ...bids.map((level) => level.size));
  const qty = Number.parseFloat(qtyText);
  const previewSlippage = book
    ? Math.abs(estimateSlippageBps(side === 'buy' ? book.asks : book.bids, Number.isFinite(qty) ? qty : 0, book.midPrice))
    : 0;
  const frontRun = kestrel?.revealed ? (kestrel.intel.frontRunBps ?? 0) : 0;

  const submit = async (): Promise<void> => {
    if (!Number.isFinite(qty) || qty <= 0) {
      setTicketStatus('invalid quantity');
      return;
    }
    const route = proxy ? findLowestHeatRoute(world, 'us-east-va', 'eu-north-rkv') : null;
    const ok = await execAction({
      type: 'trade',
      instrument: instrumentId,
      side,
      qty,
      orderKind: 'market',
      jitterMs: jitter ? 140 : 0,
      ...(route ? { proxyRoute: route.hops } : {}),
    });
    setTicketStatus(ok ? `${side.toUpperCase()} ${qty} ${instrumentId}` : 'order rejected');
  };

  return (
    <section data-revision={revision} className="panel flex flex-col">
      <header className="panel-header">
        <span>L2 · ORDER BOOK</span>
        <select
          aria-label="Instrument"
          value={instrumentId}
          onChange={(event) => setInstrumentId(event.target.value)}
          className="max-w-[220px] rounded-sm border border-hairline bg-obsidian px-1 py-0.5 font-mono text-[10px] text-slate-300 outline-none"
        >
          {instruments.map((meta) => (
            <option key={meta.id} value={meta.id}>
              {meta.id}
            </option>
          ))}
        </select>
      </header>

      {book ? (
        <div className="flex flex-col">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="hud-label">{instrument?.name ?? instrumentId}</span>
            <span className="font-mono text-[10px] text-slate-500">LAST {fmtPrice(book.lastPrice)}</span>
          </div>

          <div className="flex flex-col">
            {asks.map((level, index) => (
              <BookRow key={`ask-${index}`} price={level.price} size={level.size} maxSize={maxSize} side="ask" />
            ))}
          </div>

          <div className="flex items-center justify-between border-y border-hairline bg-slate-raised px-2 py-1 font-mono text-[10px]">
            <span className="text-slate-400">
              SPREAD <span className="text-amber">{book.spreadBps.toFixed(1)}bps</span>
            </span>
            <span className="text-phosphor">MID {fmtPrice(book.midPrice)}</span>
          </div>

          <div className="flex flex-col">
            {bids.map((level, index) => (
              <BookRow key={`bid-${index}`} price={level.price} size={level.size} maxSize={maxSize} side="bid" />
            ))}
          </div>

          <div className="border-t border-hairline px-2 py-1.5">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="hud-label">ALPHA DECAY</span>
              <span className="text-phosphor">
                ALPHA {book.alpha.toFixed(4)} · AGE {book.alphaAgeTicks}t
              </span>
            </div>
            <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-hairline">
              <div
                className="h-full rounded-full bg-phosphor shadow-[0_0_8px_rgba(34,211,238,0.7)]"
                style={{ width: `${(clamp(book.alpha / ALPHA_FULL, 0, 1) * 100).toFixed(1)}%` }}
              />
            </div>
            {kestrel?.revealed ? (
              <div className="mt-1 font-mono text-[10px] text-crimson">
                KESTREL FRONT-RUN {(kestrel.intel.frontRunBps ?? 0).toFixed(1)}bps
              </div>
            ) : null}
          </div>

          <div className="space-y-1 border-t border-hairline px-2 py-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={side === 'buy'}
                onClick={() => setSide('buy')}
                className={`btn px-2 py-0.5 text-[9px] ${side === 'buy' ? 'border-emerald/60 text-emerald' : ''}`}
              >
                BUY
              </button>
              <button
                type="button"
                aria-pressed={side === 'sell'}
                onClick={() => setSide('sell')}
                className={`btn px-2 py-0.5 text-[9px] ${side === 'sell' ? 'border-crimson/60 text-crimson' : ''}`}
              >
                SELL
              </button>
              <input
                aria-label="Order quantity"
                value={qtyText}
                onChange={(event) => setQtyText(event.target.value)}
                className="w-16 rounded-sm border border-hairline bg-obsidian px-1.5 py-0.5 font-mono text-[10px] text-slate-200 outline-none focus:border-phosphor/60"
              />
              <button type="button" className="btn ml-auto px-2 py-0.5 text-[9px]" onClick={() => void submit()}>
                EXECUTE
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[9px] text-slate-400">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={jitter} onChange={(event) => setJitter(event.target.checked)} className="accent-phosphor" />
                JITTER
              </label>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={proxy} onChange={(event) => setProxy(event.target.checked)} className="accent-phosphor" />
                PROXY
              </label>
              <span className={previewSlippage > 8 ? 'text-crimson' : 'text-slate-400'}>
                ~{previewSlippage.toFixed(1)}bps
              </span>
            </div>

            {frontRun > 3 && !jitter ? (
              <p className="text-[9px] text-crimson">
                KESTREL CADENCE PROFILING ACTIVE · enable JITTER or expect front-running
              </p>
            ) : null}
            {ticketStatus ? <p className="text-[9px] text-phosphor">{ticketStatus}</p> : null}
          </div>
        </div>
      ) : (
        <div className="p-3 font-mono text-[11px] text-slate-500">NO BOOK FOR {instrumentId}</div>
      )}
    </section>
  );
}
