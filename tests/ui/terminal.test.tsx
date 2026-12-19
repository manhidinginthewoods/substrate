// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { TerminalPane } from '../../src/ui/TerminalPane';
import { useSubstrate } from '../../src/ui/store';
import {
  SUBSTRATE_MONACO_THEME,
  SUBSTRATE_THEME_COLORS,
  SUBSTRATE_THEME_RULES,
  languageForPath,
} from '../../src/ui/monacoConfig';

afterEach(() => {
  cleanup();
});

describe('monacoConfig', () => {
  it('maps paths to monaco language ids', () => {
    expect(languageForPath('/scripts/trader.ts')).toBe('typescript');
    expect(languageForPath('/scripts/widget.tsx')).toBe('typescript');
    expect(languageForPath('/scripts/helper.js')).toBe('typescript');
    expect(languageForPath('/scripts/data.json')).toBe('json');
    expect(languageForPath('/docs/README.md')).toBe('markdown');
    expect(languageForPath('/scripts/notes.txt')).toBe('plaintext');
    expect(languageForPath('/scripts/no-extension')).toBe('plaintext');
    expect(languageForPath('/scripts/data.json?raw')).toBe('json');
  });

  it('exposes a well-formed obsidian theme', () => {
    expect(SUBSTRATE_MONACO_THEME).toBe('substrate-obsidian');

    expect(SUBSTRATE_THEME_RULES.length).toBeGreaterThan(0);
    for (const rule of SUBSTRATE_THEME_RULES) {
      expect(rule.token.length).toBeGreaterThan(0);
      expect(rule.foreground).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(SUBSTRATE_THEME_RULES.find((rule) => rule.token === 'comment')).toEqual({
      token: 'comment',
      foreground: '#475569',
      fontStyle: 'italic',
    });

    expect(SUBSTRATE_THEME_COLORS['editor.background']).toBe('#06080b');
    expect(SUBSTRATE_THEME_COLORS['editorCursor.foreground']).toBe('#22d3ee');
    for (const color of Object.values(SUBSTRATE_THEME_COLORS)) {
      expect(color).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
    }
  });
});

describe('TerminalPane', () => {
  function setup() {
    const onSimlab = vi.fn();
    const onAblation = vi.fn();
    render(<TerminalPane onSimlab={onSimlab} onAblation={onAblation} />);
    return {
      user: userEvent.setup(),
      onSimlab,
      onAblation,
      input: screen.getByRole('textbox'),
    };
  }

  it('help lists the available commands', async () => {
    const { user, input } = setup();
    await user.type(input, 'help{Enter}');

    const output = screen.getByTestId('terminal-output').textContent ?? '';
    for (const command of ['ls', 'cat', 'rm', 'ps', 'status', 'regions', 'slas', 'audit', 'speed', 'tail', 'tap', 'deploy', 'crisis', 'simlab', 'ablation', 'clear', 'echo']) {
      expect(output).toContain(command);
    }
  });

  it('ls shows a script path from the vfs', async () => {
    const { user, input } = setup();
    const scriptPath = useSubstrate.getState().vfs.list()[0];
    expect(scriptPath).toBeTruthy();

    await user.type(input, 'ls{Enter}');
    const output = screen.getByTestId('terminal-output').textContent ?? '';
    expect(output).toContain(scriptPath);
  });

  it('ps shows an agent id', async () => {
    const { user, input } = setup();
    const agent = useSubstrate.getState().world.agents[0];
    expect(agent).toBeTruthy();

    await user.type(input, 'ps{Enter}');
    const output = screen.getByTestId('terminal-output').textContent ?? '';
    expect(output).toContain(agent.id);
  });

  it('reports unknown commands as errors', async () => {
    const { user, input } = setup();
    await user.type(input, 'definitely-not-a-command{Enter}');

    const output = screen.getByTestId('terminal-output').textContent ?? '';
    expect(output).toContain('unknown command');
  });

  it('dispatches simlab through the callback', async () => {
    const { user, input, onSimlab } = setup();
    await user.type(input, 'simlab{Enter}');

    expect(await screen.findByText('sim-lab run dispatched')).toBeTruthy();
    expect(onSimlab).toHaveBeenCalledTimes(1);
  });

  it('cat prints a script and rm deletes it', async () => {
    const { user, input } = setup();
    const path = useSubstrate.getState().vfs.list()[0];
    if (!path) throw new Error('expected a seeded script');
    const content = useSubstrate.getState().vfs.read(path) ?? '';

    await user.type(input, `cat ${path}{Enter}`);
    expect(screen.getByTestId('terminal-output').textContent).toContain('ctx.');

    await user.type(input, `rm ${path}{Enter}`);
    expect(screen.getByTestId('terminal-output').textContent).toContain(`removed ${path}`);
    expect(useSubstrate.getState().vfs.read(path)).toBeNull();

    // Restore the shared store for the rest of the file.
    useSubstrate.getState().vfs.write(path, content);
  });

  it('sets the simulation speed and rejects invalid values', async () => {
    const { user, input } = setup();
    await user.type(input, 'speed 20{Enter}');
    expect(useSubstrate.getState().simSpeed).toBe(20);
    await user.type(input, 'speed 1{Enter}');
    expect(useSubstrate.getState().simSpeed).toBe(1);
    await user.type(input, 'speed 9{Enter}');
    expect(screen.getByTestId('terminal-output').textContent).toContain('usage: speed');
  });

  it('status and regions report live state', async () => {
    const { user, input } = setup();
    await user.type(input, 'status{Enter}');
    await user.type(input, 'regions{Enter}');
    const output = screen.getByTestId('terminal-output').textContent ?? '';
    expect(output).toContain('tick');
    expect(output).toContain('us-east-va');
    expect(output).toContain('/MWh');
  });

  it('completes commands and script paths with Tab', async () => {
    const { user, input } = setup();
    await user.type(input, 'sta');
    await user.keyboard('{Tab}');
    expect((input as HTMLInputElement).value).toBe('status ');

    await user.clear(input);
    await user.type(input, 'cat /scripts/tr');
    await user.keyboard('{Tab}');
    expect((input as HTMLInputElement).value.startsWith('cat /scripts/tr')).toBe(true);
  });
});
