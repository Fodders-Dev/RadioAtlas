import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const SHOTS_DIR = process.env.TABLET_SHOTS === '1'
  ? join(process.cwd(), '..', '..', 'output', 'playwright', 'tablet-fix')
  : null;

if (SHOTS_DIR) {
  mkdirSync(SHOTS_DIR, { recursive: true });
}

const maybeShot = async (page: Page, name: string) => {
  if (!SHOTS_DIR) return;
  await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`), fullPage: false });
};

const setupPointsRoute = async (page: Page) => {
  await page.route('**/catalog/points**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: stations.map((station) => ({
          id: station.stationuuid,
          lat: station.geo_lat,
          lon: station.geo_long,
          country: station.country,
          state: station.state,
          name: station.name
        })),
        mappedStations: stations.length,
        totalStations: stations.length
      })
    })
  );
};

const rect = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return null;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height
    };
  }, selector);

const hasHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

test.beforeEach(async ({ page }) => {
  await installMediaMocks(page);
  await mockStations(page);
  await setupPointsRoute(page);
});

test('tablet 912x720 keeps desktop rail visible and closes Globe dock gap', async ({ page }) => {
  await page.setViewportSize({ width: 912, height: 720 });
  await seedRadioState(page, {
    queue: stations.slice(0, 4),
    queueCurrentIndex: 0,
    playbackHistory: [stations[0]]
  });
  await page.goto('/?calm=1');
  await expect(page.locator('.app-navigation-desktop')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-calm-discovery-stage]')).toBeVisible({ timeout: 15_000 });
  const nav = await rect(page, '.app-navigation-desktop');
  expect(nav).not.toBeNull();
  expect(nav!.width).toBeGreaterThanOrEqual(80);
  expect(await hasHorizontalOverflow(page)).toBe(false);
  await maybeShot(page, 'home-912x720-dock');

  await page.locator('.app-navigation-desktop').getByRole('button', { name: /Глобус|Globe/ }).click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  const panel = await rect(page, '.explorer-panel');
  const mini = await rect(page, '.calm-mini');
  expect(panel).not.toBeNull();
  expect(mini).not.toBeNull();
  expect(mini!.top - panel!.bottom).toBeLessThanOrEqual(28);
  expect(mini!.top - panel!.bottom).toBeGreaterThanOrEqual(0);
  expect(await hasHorizontalOverflow(page)).toBe(false);
  await maybeShot(page, 'globe-912x720-dock');
});

test('tablet portrait Feed keeps right rail clear of track card across 768/820/834', async ({ page }) => {
  await seedRadioState(page, {
    queue: stations.slice(0, 4),
    queueCurrentIndex: 0,
    playbackHistory: [stations[0]]
  });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: /Лента|Feed/ }).click();
  await expect(page.locator('.station-feed-overlay')).toBeVisible({ timeout: 15_000 });

  for (const vp of [
    { width: 768, height: 1024 },
    { width: 820, height: 1180 },
    { width: 834, height: 1112 }
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(150);
    const rail = await rect(page, '.station-feed-overlay .calm-slide-rail');
    const track = await rect(page, '.station-feed-overlay .calm-slide-track');
    const topBar = await rect(page, '.station-feed-overlay .calm-slide-top');
    if (rail && track) {
      expect(rail.bottom, `Feed rail overlaps track at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(track.top - 2);
    }
    if (rail && topBar) {
      expect(rail.top, `Feed rail collides with top bar at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(topBar.bottom + 2);
    }
    expect(await hasHorizontalOverflow(page)).toBe(false);
    if (vp.width === 768) await maybeShot(page, 'feed-768x1024');
  }
});

test('tablet landscape 1024x768 and 1180x820 give Globe 2 columns and clear Home previews', async ({ page }) => {
  await seedRadioState(page, {
    queue: stations.slice(0, 4),
    queueCurrentIndex: 0,
    playbackHistory: [stations[0]]
  });
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/?calm=1');
  await expect(page.locator('[data-calm-discovery-stage]')).toBeVisible({ timeout: 15_000 });
  const p1 = await rect(page, '.calm-stage-preview-1');
  const p2 = await rect(page, '.calm-stage-preview-2');
  if (p1 && p2) {
    expect(p1.right).toBeLessThanOrEqual(p2.left + 8);
  }
  expect(await hasHorizontalOverflow(page)).toBe(false);
  await maybeShot(page, 'home-1180x820-dock');

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator('.app-navigation-desktop').getByRole('button', { name: /Глобус|Globe/ }).click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  const stage = await rect(page, '.explorer-stage');
  const panel = await rect(page, '.explorer-panel');
  expect(stage).not.toBeNull();
  expect(panel).not.toBeNull();
  expect(stage!.right).toBeLessThan(panel!.left);
  const surpriseBg = await page.evaluate(() => getComputedStyle(document.querySelector('.explorer-surprise')!).backgroundColor);
  expect(surpriseBg).not.toBe('rgba(0, 0, 0, 0)');
  expect(await hasHorizontalOverflow(page)).toBe(false);
  await maybeShot(page, 'globe-1024x768-dock');

  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(150);
  const stageWide = await rect(page, '.explorer-stage');
  const panelWide = await rect(page, '.explorer-panel');
  expect(stageWide!.right).toBeLessThan(panelWide!.left);
  expect(await hasHorizontalOverflow(page)).toBe(false);
});

test('tablet Library keeps bottom scroll padding and calm Lira disables fullscreen blur', async ({ page }) => {
  await seedRadioState(page, {
    queue: stations.slice(0, 4),
    queueCurrentIndex: 0,
    playbackHistory: [stations[0]]
  });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: /Моё|Library/ }).click();
  await expect(page.locator('.library-preview')).toBeVisible({ timeout: 15_000 });
  const portraitPad = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.library-preview')!).paddingBottom));
  expect(portraitPad).toBeGreaterThanOrEqual(160);
  expect(await hasHorizontalOverflow(page)).toBe(false);
  await maybeShot(page, 'library-768x1024-dock');

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(100);
  const landscapePad = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.library-preview')!).paddingBottom));
  expect(landscapePad).toBeGreaterThanOrEqual(100);

  const liraBtn = page.locator('.app-navigation-desktop').getByRole('button', { name: /Лира|Lira/ });
  if (await liraBtn.isVisible().catch(() => false)) {
    await liraBtn.click();
    await expect(page.locator('.chat-sheet[data-calm="true"] .chat-sheet-card')).toBeVisible({ timeout: 15_000 });
    const blur = await page.evaluate(() => getComputedStyle(document.querySelector('.chat-sheet[data-calm="true"] .chat-sheet-card')!).backdropFilter);
    expect(blur).toBe('none');
    expect(await hasHorizontalOverflow(page)).toBe(false);
  }
});
