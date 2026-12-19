import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'docs/screenshots';

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

/** Collect everything the browser reports as an error. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function tick(page: Page): Promise<number> {
  const text = await page.getByTestId('world-tick').textContent();
  return Number.parseInt(text ?? '0', 10);
}

test('boot overlay renders and the judge demo starts cleanly', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');

  await expect(page.locator('h1')).toHaveText('SUBSTRATE');
  await expect(page.getByText('TOKENS PRE-LOADED · ZERO RAG', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/boot.png` });

  await page.getByRole('button', { name: /RUN 60s DEMO/ }).click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();
  await expect(page.getByText('GUIDED DEMO · 1/5')).toBeVisible();
  await page.getByRole('button', { name: 'SKIP' }).click();
  await expect(page.getByText('GUIDED DEMO · 1/5')).toHaveCount(0);

  // `?` opens the shortcuts overlay; Escape closes it.
  await page.keyboard.press('?');
  await expect(page.getByText('KEYBOARD SHORTCUTS')).toBeVisible();
  await expect(page.getByText('Command Palette')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('KEYBOARD SHORTCUTS')).toHaveCount(0);

  await page.screenshot({ path: `${SHOTS}/cyberdeck.png` });

  expect(errors).toEqual([]);
});

test('worker ticks and IndexedDB persistence resume the empire', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /ENTER LIVE CRISIS/ }).click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();

  await page.getByRole('button', { name: '20x' }).click();
  const start = await tick(page);
  await expect.poll(() => tick(page), { timeout: 30_000 }).toBeGreaterThan(start);
  // Autosave fires every 10 ticks.
  await expect.poll(() => tick(page), { timeout: 30_000 }).toBeGreaterThan(11);

  await page.reload();
  const resume = page.getByRole('button', { name: /RESUME EMPIRE/ });
  await expect(resume).toBeVisible();
  const resumeLabel = (await resume.textContent()) ?? '';
  const savedTick = Number((/TICK ([\d,]+)/.exec(resumeLabel)?.[1] ?? '0').replace(/,/g, ''));
  expect(savedTick).toBeGreaterThan(0);
  await resume.click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();
  expect(await tick(page)).toBeGreaterThanOrEqual(savedTick);

  expect(errors).toEqual([]);
});

test('modals, Sim-Lab, scalpel and laptop viewport fit', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /ENTER LIVE CRISIS/ }).click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();

  // Prompt inspector: live 4-block wire view.
  await page.getByRole('button', { name: 'INSPECT PROMPT' }).click();
  await expect(page.getByText('BLOCK 1 · SYSTEM')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/no temperature/)).toBeVisible();
  await expect(page.getByText(/strict json_schema/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/prompt-inspector.png` });
  await page.getByRole('button', { name: 'Close prompt inspector' }).click();

  // Ledger -> Evidence Wall (ledger generated in the worker).
  await page.getByRole('button', { name: 'Open context ledger' }).click();
  await expect(page.getByText(/EVIDENCE \(/)).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: 'WALL' }).click();
  await expect(page.getByText('ROOT · CAUSE')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/evidence-wall.png` });
  await page.getByRole('button', { name: 'Close ledger' }).click();

  // Real worker-backed Sim-Lab race.
  await page.getByRole('button', { name: 'RUN 200X A/B RACE' }).click();
  await expect(page.getByText('Final Equity')).toBeVisible({ timeout: 120_000 });

  // Time-travel scrubber over the recorded race frames.
  await page.getByLabel('Time-travel scrubber').fill('10');
  await expect(page.getByText(/^t=\d+$/)).toBeVisible();
  await expect(page.getByText('BASELINE', { exact: true })).toBeVisible();

  // Ablation + Context Scalpel.
  await page.getByRole('button', { name: 'RUN 128K vs RAG vs 2M ABLATION' }).click();
  await expect(page.getByText('Regime comparison')).toBeVisible({ timeout: 120_000 });

  // Judge-supplied RAG query re-runs retrieval against the same ledger.
  await page.getByLabel('RAG query').fill('power thermal calibration');
  await page.getByRole('button', { name: 'RUN RAG' }).click();
  await expect(page.getByText(/query: power thermal calibration/)).toBeVisible({ timeout: 120_000 });

  await page.getByRole('button', { name: 'COMPUTE SCALPEL' }).click();
  await expect(page.getByLabel('Context window')).toBeVisible({ timeout: 120_000 });
  await page.screenshot({ path: `${SHOTS}/ablation-scalpel.png` });

  // Adversarial decoys: RAG gets hijacked while Savant still finds every hop.
  await page.getByRole('button', { name: '90%', exact: true }).click();
  await expect(page.getByText(/DECOY HIT/)).toBeVisible({ timeout: 120_000 });

  // Script profiler & log console.
  await page.getByRole('button', { name: 'PROFILER & LOGS' }).click();
  await expect(page.getByText('SCRIPT PROFILES')).toBeVisible();
  await expect(page.getByText('CTX.LOG CONSOLE')).toBeVisible();

  // Both laptop viewports: no horizontal page overflow, key chrome unclipped.
  for (const size of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size);
    for (const label of ['SUBSTRATE // CYBERDECK', 'COPY LINK']) {
      const locator = page.getByText(label).first();
      await expect(locator).toBeVisible();
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
      }
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }

  expect(errors).toEqual([]);
});

test('command palette, shadow ops, terminal and forged deep link', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /ENTER LIVE CRISIS/ }).click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();

  // Cmd/Ctrl+K palette -> Shadow Ops.
  await page.keyboard.press('Control+K');
  await expect(page.getByLabel('Command search')).toBeVisible();
  await page.getByLabel('Command search').fill('shadow');
  await page.getByRole('button', { name: 'Open Shadow Ops' }).click();
  await expect(page.getByText(/SUPPLY-CHAIN LINEAGE DAG/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/shadow-ops.png` });
  await page.getByRole('button', { name: 'Close shadow ops' }).click();

  // Terminal command execution.
  const terminalInput = page.getByLabel('terminal input');
  await terminalInput.fill('status');
  await terminalInput.press('Enter');
  await expect(page.getByTestId('terminal-output')).toContainText('tick');

  // Campaign strip and the forensic X-ray gate.
  await expect(page.getByLabel('5-act campaign').first()).toBeVisible();
  const xray = page.getByRole('button', { name: /FORENSIC X-RAY/ });
  await expect(xray).toBeVisible();
  const xrayBefore = (await xray.textContent()) ?? '';
  await xray.click();
  await expect(xray).not.toHaveText(xrayBefore);

  // Forged deep link in a fresh page (must not clobber this session's save).
  const forged = await page.context().newPage();
  const forgedErrors = watchErrors(forged);
  await forged.goto('/?forge=vendor-poison,thermal-hijack&seed=99&tokens=200000');
  await expect(forged.getByTestId('tiling-shell')).toBeVisible({ timeout: 30_000 });
  await expect(forged.getByText(/Forged crisis/).first()).toBeVisible({ timeout: 30_000 });
  expect(forgedErrors).toEqual([]);
  await forged.close();

  // Shared .ts strategy URL: loads into /scripts and is immediately raceable.
  const shared = await page.context().newPage();
  const sharedErrors = watchErrors(shared);
  const payload = Buffer.from(
    JSON.stringify({ path: '/scripts/shared.ts', content: 'ctx.log.info("shared strategy");' }),
  ).toString('base64url');
  await shared.goto(`/?crisis=crisis-1-ghost-slippage&seed=42&script=${payload}`);
  await expect(shared.getByTestId('tiling-shell')).toBeVisible({ timeout: 30_000 });
  await expect(shared.getByText('shared.ts').first()).toBeVisible({ timeout: 30_000 });
  expect(sharedErrors).toEqual([]);
  await shared.close();

  expect(errors).toEqual([]);
});

test('scratch quickstart, codex and theme screenshots', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /START FROM SCRATCH/ }).click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();
  await expect(page.getByText(/ERA I QUICKSTART/)).toBeVisible();
  await page.getByLabel('Dismiss quickstart').click();
  await expect(page.getByText(/ERA I QUICKSTART/)).toHaveCount(0);

  // Codex archive.
  await page.getByRole('button', { name: 'CODEX' }).click();
  await expect(page.getByText('CODEX · LORE ARCHIVE')).toBeVisible();
  await expect(page.getByText(/\d+\/20 UNLOCKED/)).toBeVisible();
  await page.getByRole('button', { name: 'Close codex' }).click();

  // Theme screenshots (Amber then Emerald, then back to Obsidian).
  await page.getByRole('button', { name: 'SETTINGS' }).click();
  for (const theme of [
    { value: 'amber', file: 'theme-amber.png' },
    { value: 'emerald', file: 'theme-emerald.png' },
  ]) {
    await page.getByLabel('Theme').selectOption(theme.value);
    await page.screenshot({ path: `${SHOTS}/${theme.file}` });
  }
  await page.getByLabel('Theme').selectOption('obsidian');
  await page.getByRole('button', { name: 'Close settings' }).click();

  expect(errors).toEqual([]);
});

test('model lab, rivals, showdown export and deploy rollback', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /ENTER LIVE CRISIS/ }).click();
  await expect(page.getByTestId('tiling-shell')).toBeVisible();

  // Rivals Intelligence Board.
  await page.getByRole('button', { name: 'RIVALS' }).click();
  await expect(page.getByText('RIVALS INTELLIGENCE BOARD')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/rivals.png` });
  await page.getByRole('button', { name: 'Close rivals' }).click();

  // Model Lab synthesis.
  await page.getByRole('button', { name: 'FLEET', exact: true }).click();
  await expect(page.getByText(/FLEET & MODEL ZOO/)).toBeVisible();
  await page.getByRole('button', { name: 'MODEL LAB' }).click();
  await page.getByRole('button', { name: 'SYNTHESIZE & PLACE' }).click();
  await expect(page.getByText('SYNTHESIZED VARIANTS')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/model-lab.png` });
  await page.getByRole('button', { name: 'Close fleet manager' }).click();

  // Showdown matrix + CSV export.
  await page.getByRole('button', { name: 'SHOWDOWN' }).click();
  await page.getByRole('button', { name: 'RUN SHOWDOWN' }).click();
  await expect(page.getByText('Savant Full Ledger')).toBeVisible({ timeout: 120_000 });
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'EXPORT CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('substrate-showdown.csv');

  // Deploy -> History -> Rollback.
  const terminal = page.getByLabel('terminal input');
  await terminal.fill('deploy');
  await terminal.press('Enter');
  await expect(page.getByTestId('terminal-output')).toContainText('sandbox restarted');
  await page.getByRole('button', { name: 'HISTORY' }).click();
  await expect(page.getByText(/DEPLOY HISTORY/)).toBeVisible();
  await page.getByRole('button', { name: 'ROLLBACK' }).first().click();
  await expect(page.getByText('rollback').first()).toBeVisible({ timeout: 30_000 });

  expect(errors).toEqual([]);
});
