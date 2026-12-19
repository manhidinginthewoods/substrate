/**
 * Tactile CLI over the live store.
 *
 * Every command that can be implemented from real engine state is: the VFS,
 * agents, the world ledger, relay taps, sandbox redeploys and preset boots all
 * go through the same store the rest of the UI uses. `simlab` and `ablation`
 * are delegated to the parent because they own their workers.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useSubstrate } from './store';

export interface TerminalPaneProps {
  onSimlab: () => void | Promise<void>;
  onAblation: () => void | Promise<void>;
}

type TerminalLineKind = 'input' | 'output' | 'error';

interface TerminalLine {
  id: number;
  kind: TerminalLineKind;
  text: string;
}

const PROMPT = 'substrate@node:~$';

const COMMANDS: ReadonlyArray<{ name: string; description: string }> = [
  { name: 'help', description: 'list available commands' },
  { name: 'ls', description: 'list VFS script paths' },
  { name: 'cat <path>', description: 'print a script from the VFS' },
  { name: 'rm <path>', description: 'delete a script from the VFS' },
  { name: 'ps', description: 'list agents (id, role, status)' },
  { name: 'status', description: 'empire + clock summary' },
  { name: 'regions', description: 'regional tariff and thermal state' },
  { name: 'slas', description: 'inference contracts' },
  { name: 'audit', description: 'heat vectors, shells and honeypots' },
  { name: 'speed <0|1|5|20>', description: 'set simulation speed' },
  { name: 'tail [n]', description: 'show the last n world events' },
  { name: 'tap <relayId>', description: 'attach a passive tap to a relay' },
  { name: 'deploy', description: 'reload the script repo into the sandbox' },
  { name: 'crisis [1-5]', description: 'boot a crisis preset' },
  { name: 'simlab', description: 'run the Sim-Lab comparison' },
  { name: 'ablation', description: 'run the context ablation' },
  { name: 'clear', description: 'clear the terminal' },
  { name: 'echo <text>', description: 'print text' },
];

const CRISIS_IDS = [
  'crisis-1-ghost-slippage',
  'crisis-2-phantom-megawatt',
  'crisis-3-honeypot-checkpoint',
  'crisis-4-shadow-training',
  'crisis-5-echo-awakening',
] as const;

let lineSeq = 0;
function makeLine(kind: TerminalLineKind, text: string): TerminalLine {
  lineSeq += 1;
  return { id: lineSeq, kind, text };
}

export function TerminalPane({ onSimlab, onAblation }: TerminalPaneProps) {
  const [lines, setLines] = useState<TerminalLine[]>(() => [
    makeLine('output', 'SUBSTRATE console · type `help` for commands'),
  ]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const terminalPrefill = useSubstrate((s) => s.terminalPrefill);
  const setTerminalPrefill = useSubstrate((s) => s.setTerminalPrefill);
  const outputRef = useRef<HTMLDivElement | null>(null);

  // The command palette can prefill a command in the terminal.
  useEffect(() => {
    if (terminalPrefill === null) return;
    setInput(terminalPrefill);
    setTerminalPrefill(null);
  }, [terminalPrefill, setTerminalPrefill]);

  const append = useCallback((...entries: TerminalLine[]) => {
    setLines((previous) => [...previous, ...entries]);
  }, []);

  useEffect(() => {
    const output = outputRef.current;
    if (output) output.scrollTop = output.scrollHeight;
  }, [lines]);

  const run = useCallback(
    async (raw: string): Promise<void> => {
      const commandLine = raw.trim();
      const argv = commandLine.split(/\s+/).filter(Boolean);
      if (argv.length === 0) return;
      const [command, ...args] = argv;

      append(makeLine('input', `${PROMPT} ${commandLine}`));
      setHistory((previous) =>
        previous[previous.length - 1] === commandLine ? previous : [...previous, commandLine],
      );
      setHistoryIndex(null);

      const output: TerminalLine[] = [];
      const store = () => useSubstrate.getState();

      try {
        switch (command) {
          case 'help':
            output.push(makeLine('output', 'available commands:'));
            for (const entry of COMMANDS) {
              output.push(makeLine('output', `  ${entry.name.padEnd(16)} ${entry.description}`));
            }
            break;
          case 'ls': {
            const paths = store().vfs.list();
            if (paths.length === 0) output.push(makeLine('output', '(no scripts in the vfs)'));
            for (const path of paths) output.push(makeLine('output', path));
            break;
          }
          case 'cat': {
            const path = args[0];
            if (path === undefined) {
              output.push(makeLine('error', 'usage: cat <path>'));
              break;
            }
            const content = store().vfs.read(path);
            if (content === null) {
              output.push(makeLine('error', `cat: no such file: ${path}`));
            } else {
              for (const line of content.split('\n')) output.push(makeLine('output', line));
            }
            break;
          }
          case 'rm': {
            const path = args[0];
            if (path === undefined) {
              output.push(makeLine('error', 'usage: rm <path>'));
              break;
            }
            if (store().vfs.delete(path)) {
              store().bumpRevision();
              output.push(makeLine('output', `removed ${path}`));
            } else {
              output.push(makeLine('error', `rm: no such file: ${path}`));
            }
            break;
          }
          case 'status': {
            const { world, simSpeed, preset, activeCrisis } = store();
            output.push(
              makeLine(
                'output',
                `tick ${world.tick} · era ${world.era} · ${preset}${preset === 'crisis' ? ` (${activeCrisis})` : ''} · speed ${simSpeed}x`,
              ),
            );
            output.push(
              makeLine(
                'output',
                `capital $${world.player.capital.toFixed(0)} · net $${world.player.netPerHour.toFixed(0)}/hr · agents ${world.agents.length} · heat ${world.metrics.peakHeat.toFixed(0)} · power ${world.metrics.powerMW.toFixed(3)}MW`,
              ),
            );
            break;
          }
          case 'regions': {
            const regions = Object.values(store().world.regions).filter((r) => !r.darkFiber || r.revealed);
            for (const region of regions) {
              output.push(
                makeLine(
                  'output',
                  `${region.id.padEnd(14)} $${region.powerPricePerMWh.toFixed(0).padStart(3)}/MWh  ${region.tempC.toFixed(1).padStart(5)}°C  util ${(region.utilization * 100).toFixed(0).padStart(3)}%  ${region.throttled ? 'THROTTLED' : 'nominal'}`,
                ),
              );
            }
            break;
          }
          case 'slas': {
            const contracts = store().world.slas;
            if (contracts.length === 0) output.push(makeLine('output', '(no contracts)'));
            for (const contract of contracts) {
              output.push(
                makeLine(
                  'output',
                  `${contract.id.padEnd(18)} ${contract.status.padEnd(9)} ${contract.modelId.padEnd(22)} ${contract.regionId.padEnd(14)} $${contract.rewardPerHour.toFixed(0)}/hr`,
                ),
              );
            }
            break;
          }
          case 'audit': {
            const { world } = store();
            const heat = world.audit;
            output.push(
              makeLine(
                'output',
                `grid ${heat.gridTelemetry.toFixed(1)} · kyc ${heat.regulatoryKyc.toFixed(1)} · corp ${heat.corporateThreat.toFixed(1)} · peak ${world.metrics.peakHeat.toFixed(1)}`,
              ),
            );
            output.push(makeLine('output', `shells ${heat.shellCompanies.length} · honeypots ${heat.honeypots.length} (discovered ${heat.honeypots.filter((h) => h.discovered).length}) · taps ${world.taps.length} · exploits ${world.exploits.length}`));
            break;
          }
          case 'speed': {
            const parsed = Number.parseInt(args[0] ?? '', 10);
            if (parsed !== 0 && parsed !== 1 && parsed !== 5 && parsed !== 20) {
              output.push(makeLine('error', 'usage: speed <0|1|5|20>'));
              break;
            }
            store().setSimSpeed(parsed as 0 | 1 | 5 | 20);
            output.push(makeLine('output', `simulation speed set to ${parsed}x`));
            break;
          }
          case 'ps': {
            const agents = store().world.agents;
            if (agents.length === 0) output.push(makeLine('output', '(no agents)'));
            for (const agent of agents) {
              output.push(makeLine('output', `${agent.id}  ${agent.role}  ${agent.status}`));
            }
            break;
          }
          case 'tail': {
            const requested = args[0] === undefined ? 10 : Number.parseInt(args[0], 10);
            const count = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 100) : 10;
            const events = store().world.events.slice(-count);
            if (events.length === 0) output.push(makeLine('output', '(ledger is empty)'));
            for (const event of events) {
              output.push(makeLine('output', `[${event.stream}] t${event.tick} ${event.message}`));
            }
            break;
          }
          case 'tap': {
            const relayId = args[0];
            if (relayId === undefined) {
              output.push(makeLine('error', 'usage: tap <relayId>'));
              break;
            }
            const ok = await store().execAction({ type: 'tap-relay', relayId });
            if (ok) {
              output.push(makeLine('output', `tap attached: ${relayId}`));
            } else {
              output.push(
                makeLine('error', `tap failed: relay ${relayId} is unknown, uncompromised, or already tapped`),
              );
            }
            break;
          }
          case 'deploy':
            await store().reloadScripts();
            output.push(makeLine('output', 'script repo redeployed · sandbox restarted'));
            break;
          case 'crisis': {
            const requested = args[0] === undefined ? undefined : Number.parseInt(args[0], 10);
            if (args[0] !== undefined && (!Number.isFinite(requested) || requested === undefined || requested < 1 || requested > 5)) {
              output.push(makeLine('error', 'usage: crisis [1-5]'));
              break;
            }
            const crisisId = requested === undefined ? undefined : CRISIS_IDS[requested - 1];
            await store().boot('crisis', crisisId);
            output.push(makeLine('output', `crisis booted: ${crisisId ?? 'default'}`));
            break;
          }
          case 'simlab':
            await onSimlab();
            output.push(makeLine('output', 'sim-lab run dispatched'));
            break;
          case 'ablation':
            await onAblation();
            output.push(makeLine('output', 'ablation run dispatched'));
            break;
          case 'clear':
            setLines([]);
            return;
          case 'echo':
            output.push(makeLine('output', args.join(' ')));
            break;
          default:
            output.push(makeLine('error', `unknown command: ${command} · type 'help'`));
        }
      } catch (error) {
        output.push(makeLine('error', error instanceof Error ? error.message : String(error)));
      }

      if (output.length > 0) append(...output);
    },
    [append, onAblation, onSimlab],
  );

  function complete(raw: string): string {
    const parts = raw.trimStart().split(/\s+/);
    if (parts.length <= 1) {
      const fragment = parts[0] ?? '';
      const names = [...new Set(COMMANDS.map((entry) => entry.name.split(' ')[0] ?? ''))];
      const matches = names.filter((name) => name.startsWith(fragment));
      return matches.length === 1 ? `${matches[0] ?? ''} ` : raw;
    }
    const [command, ...rest] = parts;
    if (command === 'cat' || command === 'rm') {
      const fragment = rest.join(' ');
      const matches = useSubstrate
        .getState()
        .vfs.list()
        .filter((path) => path.startsWith(fragment));
      if (matches.length === 1) return `${command} ${matches[0] ?? ''}`;
    }
    return raw;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Tab') {
      event.preventDefault();
      setInput((current) => complete(current));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const raw = input;
      setInput('');
      void run(raw);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (history.length === 0) return;
      const next = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(next);
      setInput(history[next] ?? '');
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex === null) return;
      const next = historyIndex + 1;
      if (next >= history.length) {
        setHistoryIndex(null);
        setInput('');
      } else {
        setHistoryIndex(next);
        setInput(history[next] ?? '');
      }
    }
  }

  return (
    <div className="panel flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <span>Terminal</span>
        <span className="pill">node 07</span>
      </div>

      <div
        ref={outputRef}
        data-testid="terminal-output"
        role="log"
        aria-live="polite"
        className="terminal-text min-h-0 flex-1 overflow-y-auto px-3 py-2"
      >
        {lines.map((entry) => (
          <div
            key={entry.id}
            className={
              entry.kind === 'error' ? 'text-crimson' : entry.kind === 'input' ? 'text-phosphor' : 'text-slate-300'
            }
          >
            {entry.text}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t border-hairline px-3 py-2">
        <span className="shrink-0 text-phosphor">{PROMPT}</span>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="terminal input"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="terminal-text min-w-0 flex-1 bg-transparent text-slate-200 outline-none"
        />
      </div>
    </div>
  );
}
