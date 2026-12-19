// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CommandPalette, filterCommands } from '../../src/ui/CommandPalette';
import type { PaletteCommand } from '../../src/ui/CommandPalette';

const commands: PaletteCommand[] = [
  { id: 'shadow', label: 'Open Shadow Ops', hint: '4', run: () => {} },
  { id: 'demo', label: 'Run 60s Demo', run: () => {} },
  { id: 'crisis-2', label: 'Crisis 2: phantom megawatt', run: () => {} },
  { id: 'settings', label: 'Open Settings', run: () => {} },
];

describe('filterCommands', () => {
  it('matches subsequences and keeps order by relevance', () => {
    expect(filterCommands(commands, 'shad').map((c) => c.id)).toEqual(['shadow']);
    expect(filterCommands(commands, 'shadow').map((c) => c.id)).toEqual(['shadow']);
    expect(filterCommands(commands, 'c2').map((c) => c.id)).toContain('crisis-2');
    expect(filterCommands(commands, 'open').length).toBeGreaterThanOrEqual(2);
    expect(filterCommands(commands, 'zzz')).toHaveLength(0);
    expect(filterCommands(commands, '')).toHaveLength(commands.length);
  });
});

describe('CommandPalette', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<CommandPalette open={false} commands={commands} onClose={() => {}} />);
    expect(container.textContent).toBe('');
    cleanup();
  });

  it('filters, runs the selected command and closes', () => {
    const run = vi.fn();
    const onClose = vi.fn();
    render(
      <CommandPalette
        open
        commands={[{ id: 'shadow', label: 'Open Shadow Ops', run }, ...commands.slice(1)]}
        onClose={onClose}
      />,
    );
    fireEvent.change(screen.getByLabelText('Command search'), { target: { value: 'shadow' } });
    expect(screen.getByText('Open Shadow Ops')).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText('Command search'), { key: 'Enter' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });
});
