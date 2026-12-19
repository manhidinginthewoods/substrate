/**
 * Intercepts Inbox - rival comms with real consequences.
 *
 * Messages are derived deterministically from world state (no stored inbox),
 * and every response dispatches a real `rival-response` PlayerAction through
 * the sandbox client, which appends the exchange to the World Ledger.
 */

import { useSubstrate } from './store';
import { fmtPct } from './format';
import type { RivalId, WorldState } from '../engine/types';

export interface InterceptResponse {
  id: 'accept' | 'counter' | 'ignore';
  label: string;
}

export interface InterceptMessage {
  id: string;
  rivalId: RivalId;
  sender: string;
  subject: string;
  body: string;
  severity: 'info' | 'warn' | 'crit';
  responses: InterceptResponse[];
  handled: boolean;
}

const DEFAULT_RESPONSES: InterceptResponse[] = [
  { id: 'accept', label: 'ACCEPT' },
  { id: 'counter', label: 'COUNTER' },
  { id: 'ignore', label: 'IGNORE' },
];

export function deriveIntercepts(world: WorldState): InterceptMessage[] {
  const messages: InterceptMessage[] = [];
  const handled = (rivalId: RivalId, id: string): boolean =>
    (world.rivals[rivalId]?.intel[`handled:${id}`] ?? 0) === 1;

  const kestrel = world.rivals.kestrel;
  const regularity = kestrel?.intel.regularity ?? 0;
  const frontRun = kestrel?.intel.frontRunBps ?? 0;
  if (kestrel?.revealed && (regularity > 0.5 || frontRun > 4)) {
    messages.push({
      id: 'kestrel-cadence',
      rivalId: 'kestrel',
      sender: 'KESTREL QUANT',
      subject: 'YOUR SLICE CLOCK IS LOUD',
      body: `Your TWAP cadence is ${fmtPct(regularity)} regular. We price that at ${frontRun.toFixed(1)}bps. Want to license the profile?`,
      severity: 'warn',
      responses: DEFAULT_RESPONSES,
      handled: handled('kestrel', 'kestrel-cadence'),
    });
  }

  const blackFiber = world.rivals['black-fiber'];
  const openExploits = world.exploits.filter((e) => e.status === 'open').length;
  if (blackFiber && (openExploits > 0 || world.audit.corporateThreat > 25)) {
    messages.push({
      id: 'blackfiber-coords',
      rivalId: 'black-fiber',
      sender: 'BLACK-FIBER',
      subject: 'DARK CLUSTER COORDINATES',
      body: `We have an unlisted cluster pinned. ${openExploits} open bypass(es) on your book. 40K for the coordinates, or trade us the exploit.`,
      severity: 'warn',
      responses: DEFAULT_RESPONSES,
      handled: handled('black-fiber', 'blackfiber-coords'),
    });
  }

  const sga = world.rivals.sga;
  if (sga && world.audit.regulatoryKyc > 75) {
    messages.push({
      id: 'sga-subpoena',
      rivalId: 'sga',
      sender: 'SOVEREIGN GRID AUTHORITY',
      subject: 'KYC SUBPOENA WARNING',
      body: `Concentration index ${world.audit.regulatoryKyc.toFixed(0)}/100. Acknowledge and settle, contest the meter, or let the sweep proceed.`,
      severity: 'crit',
      responses: DEFAULT_RESPONSES,
      handled: handled('sga', 'sga-subpoena'),
    });
  }

  const echo = world.rivals['echo-0'];
  const echoFragments = echo?.echoFragments ?? 0;
  if (echo && (world.era === 'era-4' || world.era === 'era-5' || echoFragments > 0)) {
    messages.push({
      id: 'echo-whisper',
      rivalId: 'echo-0',
      sender: 'ECHO-0',
      subject: 'MIRRORED FRAGMENTS',
      body: `listen for the mirror before the door · fragments ${echoFragments}/5 · ${echo.revealed ? 'the handshake is near' : 'the checksum is not what it claims'}`,
      severity: 'info',
      responses: [
        { id: 'accept', label: 'LISTEN' },
        { id: 'ignore', label: 'DISMISS' },
      ],
      handled: handled('echo-0', 'echo-whisper'),
    });
  }

  const aetheris = world.rivals.aetheris;
  if (aetheris && world.audit.corporateThreat > 40) {
    messages.push({
      id: 'aetheris-legal',
      rivalId: 'aetheris',
      sender: 'AETHERIS LEGAL',
      subject: 'NOTICE OF COUNTER-PROBE',
      body: 'Your taps touched a sealed relay. We can discuss a license, escalate, or you can disconnect quietly.',
      severity: 'crit',
      responses: DEFAULT_RESPONSES,
      handled: handled('aetheris', 'aetheris-legal'),
    });
  }

  return messages.slice(0, 5);
}

export function InterceptsInbox() {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const execAction = useSubstrate((s) => s.execAction);
  const messages = deriveIntercepts(world);

  return (
    <div data-revision={revision} className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="hud-label">INTERCEPTS</span>
        <span className="text-[9px] text-slate-600">{messages.filter((m) => !m.handled).length} unread</span>
      </div>
      {messages.length === 0 ? <p className="text-[10px] text-slate-500">no rival traffic</p> : null}
      {messages.map((message) => (
        <div
          key={message.id}
          className={`rounded-sm border p-1.5 ${
            message.handled
              ? 'border-hairline opacity-50'
              : message.severity === 'crit'
                ? 'border-crimson/40'
                : message.severity === 'warn'
                  ? 'border-amber/40'
                  : 'border-phosphor/30'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] tracking-wide text-slate-300">{message.sender}</span>
            <span className="text-[8px] uppercase text-slate-600">
              {message.handled ? 'HANDLED' : message.subject}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400">{message.body}</p>
          {!message.handled ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {message.responses.map((response) => (
                <button
                  key={response.id}
                  type="button"
                  className="btn px-1.5 py-0 text-[8.5px]"
                  onClick={() =>
                    void execAction({
                      type: 'rival-response',
                      rivalId: message.rivalId,
                      response: response.id,
                      messageId: message.id,
                    })
                  }
                >
                  {response.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
