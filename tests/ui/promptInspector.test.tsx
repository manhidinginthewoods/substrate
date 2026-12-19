// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../src/ui/ledgerSource', () => ({ loadWorldLedger: vi.fn() }));

import { PromptInspectorModal, sanitizeRequestBody, truncateMiddle } from '../../src/ui/PromptInspectorModal';
import { loadWorldLedger } from '../../src/ui/ledgerSource';
import { generateWorldLedger } from '../../src/engine/haystack';

const ledger = generateWorldLedger({
  seed: 4,
  crisisId: 'crisis-1-ghost-slippage',
  targetTokens: 30_000,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PromptInspectorModal', () => {
  it('renders the four blocks, compliance badges and a truncated wire payload', async () => {
    vi.mocked(loadWorldLedger).mockResolvedValue(ledger);
    render(<PromptInspectorModal open onClose={() => {}} />);

    await waitFor(() => expect(screen.getByText('BLOCK 1 · SYSTEM')).toBeTruthy());
    for (const label of ['BLOCK 2 · LORE', 'BLOCK 3 · LEDGER', 'BLOCK 4 · TAIL']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText(/no temperature/)).toBeTruthy();
    expect(screen.getByText(/strict json_schema/)).toBeTruthy();
    expect(screen.getByText(/3.9M preflight/)).toBeTruthy();
    expect(screen.getByText(/x-session-id/)).toBeTruthy();
    expect(screen.getByText('CACHE BOUNDARY')).toBeTruthy();
    expect(screen.getAllByText(/max_tokens/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/truncated/).length).toBeGreaterThan(0);
  });

  it('truncates the middle while preserving the head and tail', () => {
    const value = `${'A'.repeat(3000)}TAIL`;
    const cut = truncateMiddle(value, 200);
    expect(cut.length).toBeLessThan(value.length);
    expect(cut.startsWith('A')).toBe(true);
    expect(cut.endsWith('TAIL')).toBe(true);
    expect(cut).toContain('truncated');
  });

  it('sanitizes messages and the schema without changing the body keys', () => {
    const body = sanitizeRequestBody({
      model: 'subq-savant-1.4',
      max_tokens: 24_000,
      messages: [{ role: 'user', content: 'x'.repeat(5000) }],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'architect_response', strict: true, schema: { big: true } },
      },
    });
    expect(body['model']).toBe('subq-savant-1.4');
    expect(body['max_tokens']).toBe(24_000);
    const messages = body['messages'] as Array<{ content: string }>;
    expect(messages[0]?.content).toContain('truncated');
    const format = body['response_format'] as { json_schema: { strict: boolean; schema: string } };
    expect(format.json_schema.strict).toBe(true);
    expect(format.json_schema.schema).toContain('Block 1');
  });
});
