// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSubstrate } from '../../src/ui/store';
import { MissionTracker } from '../../src/ui/MissionTracker';
import { OpsBar } from '../../src/ui/OpsBar';
import { EndingModal } from '../../src/ui/EndingModal';

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

describe('MissionTracker', () => {
  it('shows the current era and the real requirements for the next one', () => {
    render(<MissionTracker />);
    expect(screen.getByText(/Home-Rig Arbitrageur/)).toBeTruthy();
    expect(screen.getByText(/NEXT ·/)).toBeTruthy();
    expect(screen.getAllByText('Capital').length).toBeGreaterThan(0);
    expect(screen.getByText('Agents')).toBeTruthy();
    expect(screen.getByText(/PFLOPs/)).toBeTruthy();
    expect(screen.getByText(/Active SLAs/)).toBeTruthy();
  });
});

describe('OpsBar', () => {
  it('provisions a pod through a real PlayerAction', async () => {
    const before = useSubstrate.getState().world.regions['us-east-va']?.pods.length ?? 0;
    render(<OpsBar />);
    fireEvent.click(screen.getByText('PROVISION'));
    await waitFor(() => expect(screen.getByText(/online in us-east-va/)).toBeTruthy());
    const after = useSubstrate.getState().world.regions['us-east-va']?.pods.length ?? 0;
    expect(after).toBe(before + 1);
  });

  it('deploys a starter model onto free VRAM', async () => {
    render(<OpsBar />);
    fireEvent.click(screen.getByText('DEPLOY MODEL'));
    await waitFor(() => expect(screen.getByText(/nano-8b deployed/)).toBeTruthy());
  });
});

describe('EndingModal', () => {
  it('stays hidden until the ending is triggered', () => {
    render(<EndingModal />);
    expect(screen.queryByText('THE ALIGNMENT HORIZON')).toBeNull();
  });

  it('claims a doctrine and prestige-resets with Distilled Priors', async () => {
    const state = useSubstrate.getState();
    state.world.era = 'era-5';
    state.world.flags.echoHandshakeAvailable = true;
    useSubstrate.setState({ endingModalOpen: true, revision: state.revision + 1 });

    render(<EndingModal />);
    expect(screen.getByText('THE ALIGNMENT HORIZON')).toBeTruthy();
    const claims = screen.getAllByText(/CLAIM · \+/);
    expect(claims.length).toBe(4);
    const first = claims[0];
    if (!first) throw new Error('missing claim button');
    fireEvent.click(first);

    await waitFor(() => expect(useSubstrate.getState().world.era).toBe('era-1'));
    expect(useSubstrate.getState().world.player.distPriors).toBeGreaterThan(0);
    expect(useSubstrate.getState().endingModalOpen).toBe(false);
  });
});

describe('persistence lifecycle', () => {
  it('saves, resumes and keeps the script repo', async () => {
    useSubstrate.getState().writeScript('/scripts/custom.ts', 'ctx.log.info("custom");');
    await useSubstrate.getState().saveNow();
    const savedSeed = useSubstrate.getState().world.seed;

    useSubstrate.setState({ booted: false });
    const resumed = await useSubstrate.getState().resumeSaved();
    expect(resumed).toBe(true);
    expect(useSubstrate.getState().booted).toBe(true);
    expect(useSubstrate.getState().world.seed).toBe(savedSeed);
    expect(useSubstrate.getState().vfs.list('/scripts/')).toContain('/scripts/custom.ts');
  });

  it('exports, wipes and imports a save', async () => {
    const json = await useSubstrate.getState().exportSave();
    expect(typeof json).toBe('string');
    await useSubstrate.getState().wipeSave();
    expect(await useSubstrate.getState().resumeSaved()).toBe(false);
    const ok = await useSubstrate.getState().importSave(json ?? '');
    expect(ok).toBe(true);
    expect(useSubstrate.getState().booted).toBe(true);
  });
});
