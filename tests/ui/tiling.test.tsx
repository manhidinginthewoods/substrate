// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Split, TilingShell } from '../../src/ui/TilingShell';
import type { TilingRegions, WorkspaceId } from '../../src/ui/TilingShell';

afterEach(cleanup);

const REGION_IDS = ['topology', 'market', 'architect', 'editor', 'simlab', 'hud', 'terminal'] as const;

function makeRegions(terminal?: TilingRegions['terminal']): TilingRegions {
  return {
    topology: <div data-testid="region-topology">topology</div>,
    market: <div data-testid="region-market">market</div>,
    architect: <div data-testid="region-architect">architect</div>,
    editor: <div data-testid="region-editor">editor</div>,
    simlab: <div data-testid="region-simlab">simlab</div>,
    hud: <div data-testid="region-hud">hud</div>,
    terminal: terminal ?? <div data-testid="region-terminal">terminal</div>,
  };
}

describe('TilingShell', () => {
  const workspaces: WorkspaceId[] = ['command', 'forensics', 'simlab'];

  it.each(workspaces)('renders all seven regions in the %s workspace', (workspace) => {
    render(<TilingShell workspace={workspace} onWorkspaceChange={() => {}} regions={makeRegions()} />);

    for (const id of REGION_IDS) {
      expect(screen.getByTestId(`region-${id}`)).toBeTruthy();
    }
  });

  it('calls onWorkspaceChange with the clicked tab id', () => {
    const onWorkspaceChange = vi.fn();
    render(
      <TilingShell workspace="command" onWorkspaceChange={onWorkspaceChange} regions={makeRegions()} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'FORENSICS' }));
    expect(onWorkspaceChange).toHaveBeenCalledTimes(1);
    expect(onWorkspaceChange).toHaveBeenCalledWith('forensics');

    fireEvent.click(screen.getByRole('button', { name: 'SIM-LAB' }));
    expect(onWorkspaceChange).toHaveBeenLastCalledWith('simlab');
  });

  it('switches workspace with the 1/2/3 shortcuts when the shell has focus', () => {
    const onWorkspaceChange = vi.fn();
    render(
      <TilingShell workspace="command" onWorkspaceChange={onWorkspaceChange} regions={makeRegions()} />,
    );
    const shell = screen.getByTestId('tiling-shell');
    shell.focus();

    fireEvent.keyDown(shell, { key: '2' });
    expect(onWorkspaceChange).toHaveBeenCalledWith('forensics');

    fireEvent.keyDown(shell, { key: '3' });
    expect(onWorkspaceChange).toHaveBeenCalledWith('simlab');

    fireEvent.keyDown(shell, { key: '1' });
    expect(onWorkspaceChange).toHaveBeenCalledWith('command');
    expect(onWorkspaceChange).toHaveBeenCalledTimes(3);
  });

  it('ignores workspace shortcuts while an input is focused', () => {
    const onWorkspaceChange = vi.fn();
    render(
      <TilingShell
        workspace="command"
        onWorkspaceChange={onWorkspaceChange}
        regions={makeRegions(
          <div data-testid="region-terminal">
            <input data-testid="terminal-input" />
          </div>,
        )}
      />,
    );

    const input = screen.getByTestId('terminal-input');
    input.focus();
    fireEvent.keyDown(input, { key: '2' });
    expect(onWorkspaceChange).not.toHaveBeenCalled();
  });
});

describe('Split', () => {
  it('renders a separator with aria-valuenow and resizes with arrow keys', () => {
    render(
      <Split orientation="horizontal" initialRatio={0.5} first={<div>first</div>} second={<div>second</div>} />,
    );
    const separator = screen.getByRole('separator');
    expect(separator.getAttribute('aria-valuenow')).toBe('50');

    fireEvent.keyDown(separator, { key: 'ArrowRight' });
    expect(Number(separator.getAttribute('aria-valuenow'))).toBeGreaterThan(50);

    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(Number(separator.getAttribute('aria-valuenow'))).toBeLessThan(50);
  });

  it('clamps keyboard resizing to the minimum ratio', () => {
    render(
      <Split
        orientation="horizontal"
        initialRatio={0.2}
        minRatio={0.2}
        first={<div>first</div>}
        second={<div>second</div>}
      />,
    );
    const separator = screen.getByRole('separator');

    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(separator.getAttribute('aria-valuenow')).toBe('20');
  });

  it('uses up/down arrows for a vertical split and resets on double click', () => {
    render(
      <Split orientation="vertical" initialRatio={0.5} first={<div>first</div>} second={<div>second</div>} />,
    );
    const separator = screen.getByRole('separator');

    fireEvent.keyDown(separator, { key: 'ArrowDown' });
    expect(Number(separator.getAttribute('aria-valuenow'))).toBeGreaterThan(50);

    fireEvent.doubleClick(separator);
    expect(separator.getAttribute('aria-valuenow')).toBe('50');
  });
});
