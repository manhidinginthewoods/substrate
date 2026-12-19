// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArchitectConsole, summarizePatch } from '../../src/ui/ArchitectConsole';
import { LedgerModal } from '../../src/ui/LedgerModal';
import { useSubstrate } from '../../src/ui/store';
import type { ArchitectMessage } from '../../src/ui/store';
import type { ArchitectPatch, ForensicHop } from '../../src/architect/types';
import type { LedgerEntry } from '../../src/engine/haystack';
import { generateWorldLedger } from '../../src/engine/haystack';

vi.mock('../../src/ui/ledgerSource', () => ({
  loadWorldLedger: vi.fn(() => new Promise(() => {})),
}));

import { loadWorldLedger } from '../../src/ui/ledgerSource';
import { unifiedDiff } from '../../src/ui/diff';

beforeEach(() => {
  useSubstrate.setState({
    architectMessages: [],
    ledger: { open: false, tokenOffset: 0, highlightLogId: null },
    activeCrisis: 'crisis-1-ghost-slippage',
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function consoleProps() {
  return {
    onSendDirective: vi.fn(),
    onVerifyPatches: vi.fn(),
    onDeployPatches: vi.fn(),
  };
}

function ledgerEntry(
  id: string,
  tokenOffset: number,
  tokens: number,
  stream: LedgerEntry['stream'] = 'L2_TAPE',
): LedgerEntry {
  return { id, seq: tokenOffset, stream, tick: 1, tokenOffset, tokens, text: `[${stream}] entry ${id}` };
}

const SAMPLE_ENTRIES: LedgerEntry[] = [
  ledgerEntry('a', 0, 400),
  ledgerEntry('b', 400, 400, 'DARK_FIBER'),
  ledgerEntry('c', 800, 400, 'OSINT'),
];

describe('summarizePatch', () => {
  it('counts content lines and caps the preview at eight', () => {
    const content = Array.from({ length: 11 }, (_, index) => `line ${index + 1}`).join('\n');
    const summary = summarizePatch({
      path: '/scripts/twap.ts',
      action: 'replace',
      rationale: 'jitter the slice cadence',
      content,
    });
    expect(summary.added).toBe(11);
    expect(summary.removed).toBe(0);
    expect(summary.preview).toHaveLength(8);
    expect(summary.preview[0]).toBe('+line 1');
    expect(summary.preview[7]).toBe('+line 8');
  });

  it('collapses deletes and empty content', () => {
    expect(summarizePatch({ path: '/scripts/dead.ts', action: 'delete', rationale: 'unused' })).toEqual({
      added: 0,
      removed: 0,
      preview: ['(delete)'],
    });
    expect(summarizePatch({ path: '/scripts/stub.ts', action: 'create', rationale: 'stub', content: '' })).toEqual({
      added: 0,
      removed: 0,
      preview: [],
    });
  });
});

describe('ArchitectConsole', () => {
  it('renders a hop pill and clicking it opens the ledger at that offset', () => {
    const hop: ForensicHop = {
      hop: 3,
      log_id: 'hop-c1-03-twap-frontrun',
      token_offset_approx: 1234,
      source_stream: 'L2_TAPE',
      finding: 'anonymous counterparty front-runs the TWAP slices',
    };
    const message: ArchitectMessage = {
      id: 'm-hop',
      role: 'architect',
      content: 'Tracing the bleed.',
      hops: [hop],
    };
    useSubstrate.setState({ architectMessages: [message] });

    render(<ArchitectConsole {...consoleProps()} />);

    const label = `HOP ${hop.hop} · TOKEN #${hop.token_offset_approx.toLocaleString()} · ${hop.source_stream}`;
    fireEvent.click(screen.getByRole('button', { name: label }));

    expect(useSubstrate.getState().ledger).toEqual({
      open: true,
      tokenOffset: hop.token_offset_approx,
      highlightLogId: hop.log_id,
    });
  });

  it('calls the verify and deploy spies with the message patch list', () => {
    const patches: ArchitectPatch[] = [
      {
        path: '/scripts/twap.ts',
        action: 'replace',
        rationale: 'jitter the slice cadence',
        content: 'export const slice = 1;\nexport const jitter = 2;',
      },
    ];
    useSubstrate.setState({
      architectMessages: [{ id: 'm-patch', role: 'architect', content: 'Patch ready.', patches }],
    });
    const props = consoleProps();

    render(<ArchitectConsole {...props} />);

    fireEvent.click(screen.getByRole('button', { name: 'VERIFY IN 200X SIM-LAB' }));
    expect(props.onVerifyPatches).toHaveBeenCalledTimes(1);
    expect(props.onVerifyPatches).toHaveBeenCalledWith(patches);

    fireEvent.click(screen.getByRole('button', { name: 'HOT-DEPLOY TO FLEET' }));
    expect(props.onDeployPatches).toHaveBeenCalledTimes(1);
    expect(props.onDeployPatches).toHaveBeenCalledWith(patches);
  });
});

describe('LedgerModal', () => {
  it('highlights the entry matching highlightLogId', () => {
    useSubstrate.setState({ ledger: { open: true, tokenOffset: 500, highlightLogId: 'b' } });

    render(<LedgerModal entries={SAMPLE_ENTRIES} />);

    const highlighted = screen.getByTestId('ledger-entry-b');
    expect(highlighted.getAttribute('data-highlighted')).toBe('true');
    expect(highlighted.className).toContain('text-phosphor');
    expect(screen.getByTestId('ledger-entry-a').getAttribute('data-highlighted')).toBe('false');
    expect(screen.getByTestId('ledger-entry-c').getAttribute('data-highlighted')).toBe('false');
  });

  it('jumps to a token offset from the number input', () => {
    useSubstrate.setState({ ledger: { open: true, tokenOffset: 0, highlightLogId: null } });

    render(<LedgerModal entries={SAMPLE_ENTRIES} />);
    expect(screen.getByTestId('ledger-entry-a').getAttribute('data-highlighted')).toBe('true');

    fireEvent.change(screen.getByLabelText('Jump to token'), { target: { value: '900' } });
    fireEvent.click(screen.getByRole('button', { name: 'GO' }));

    expect(useSubstrate.getState().ledger.tokenOffset).toBe(900);
    expect(useSubstrate.getState().ledger.highlightLogId).toBeNull();
    expect(screen.getByTestId('ledger-entry-c').getAttribute('data-highlighted')).toBe('true');
  });
});

describe('directive chips', () => {
  it('tailors chips to the active crisis and submits on click', () => {
    useSubstrate.setState({ activeCrisis: 'crisis-2-phantom-megawatt' });
    const props = consoleProps();
    render(<ArchitectConsole {...props} />);
    expect(screen.getByText('Find the covert VRAM draw')).toBeTruthy();
    fireEvent.click(screen.getByText('Find the covert VRAM draw'));
    expect(props.onSendDirective).toHaveBeenCalledWith('Find the covert VRAM draw');
  });

  it('disables chips while the architect is streaming', () => {
    useSubstrate.setState({
      architectMessages: [{ id: 'm1', role: 'architect', content: 'streaming…', streaming: true }],
    });
    render(<ArchitectConsole {...consoleProps()} />);
    const chip = screen.getByText('Trace the hidden P&L bleed');
    expect((chip as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('LedgerModal crisis source', () => {
  it('loads the ledger for the active crisis instead of a hardcoded one', () => {
    useSubstrate.setState({
      activeCrisis: 'crisis-3-honeypot-checkpoint',
      ledger: { open: true, tokenOffset: 0, highlightLogId: null },
    });
    render(<LedgerModal />);
    expect(loadWorldLedger).toHaveBeenCalledWith(
      expect.any(Number),
      'crisis-3-honeypot-checkpoint',
      expect.any(Number),
      null,
    );
  });

  it('shows the generated PDF evidence with its buried footnote', async () => {
    const ledger = generateWorldLedger({
      seed: 3,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 40_000,
    });
    vi.mocked(loadWorldLedger).mockResolvedValueOnce(ledger);
    useSubstrate.setState({
      activeCrisis: 'crisis-1-ghost-slippage',
      ledger: { open: true, tokenOffset: 0, highlightLogId: null },
    });
    render(<LedgerModal />);
    await waitFor(() => expect(screen.getByText(/EVIDENCE \(1\)/)).toBeTruthy());
    fireEvent.click(screen.getByText(/EVIDENCE \(1\)/));
    await waitFor(() => expect(screen.getByText(/Project HALCYON/)).toBeTruthy());
    expect(screen.getByText(/Exhibit C-7/)).toBeTruthy();
    expect(screen.getByText('OPEN / DOWNLOAD PDF')).toBeTruthy();
  });

  it('draws the causal evidence wall and jumps to a hop on click', async () => {
    const ledger = generateWorldLedger({
      seed: 3,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 40_000,
    });
    vi.mocked(loadWorldLedger).mockResolvedValueOnce(ledger);
    useSubstrate.setState({
      activeCrisis: 'crisis-1-ghost-slippage',
      ledger: { open: true, tokenOffset: 0, highlightLogId: null },
    });
    render(<LedgerModal />);
    await waitFor(() => expect(screen.getByText('WALL')).toBeTruthy());
    fireEvent.click(screen.getByText('WALL'));

    expect(screen.getByText('ROOT · CAUSE')).toBeTruthy();
    expect(screen.getAllByText(/shared \(/).length).toBeGreaterThan(0);

    const firstHop = ledger.chain.hops[0];
    if (!firstHop) throw new Error('expected a hop');
    fireEvent.click(screen.getByLabelText('evidence node H1'));
    expect(useSubstrate.getState().ledger.tokenOffset).toBe(firstHop.tokenOffset);
  });
});

describe('diff against the live repo', () => {
  it('reports real added/removed counts from summarizePatch', () => {
    const patch: ArchitectPatch = {
      path: '/scripts/x.ts',
      action: 'replace',
      rationale: 'tighten',
      content: 'const a = 2;\nconst b = 3;',
    };
    const summary = summarizePatch(patch, 'const a = 1;\nconst b = 3;');
    expect(summary.added).toBe(1);
    expect(summary.removed).toBe(1);
    expect(summary.preview).toContain('+const a = 2;');
    expect(summary.preview).toContain('-const a = 1;');
  });

  it('keeps LCS alignment across insertions and deletions', () => {
    const diff = unifiedDiff('a\nb\nc\nd', 'a\nc\nd\ne');
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.lines.filter((line) => line.kind === 'context').length).toBe(3);
  });

  it('falls back to add-all/remove-all for oversized inputs', () => {
    const big = Array.from({ length: 1300 }, (_, i) => `line-${i}`).join('\n');
    const diff = unifiedDiff(big, 'small');
    expect(diff.removed).toBe(1300);
    expect(diff.added).toBe(1);
  });
});
