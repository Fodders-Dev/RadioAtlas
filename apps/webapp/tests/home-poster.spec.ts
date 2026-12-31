import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

test('poster home keeps its name and track controls before and after a find is saved', async ({ page }) => {
  for (const width of [320, 834, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 844 : 900 });
    await mockStations(page);
    await installMediaMocks(page);
    await seedRadioState(page);
    await page.goto('/?calm=1');
    await expect(page.locator('[data-calm-home] h1')).toHaveText('RadioAtlas');
    await expect(page.locator('[data-calm-search-trigger]')).toBeVisible();
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(noOverflow).toBe(true);
    const play = page.locator('[data-stage-play]');
    const playBefore = await play.boundingBox();
    await page.locator('[data-stage-play]').click();
    await expect(page.locator('[data-calm-discovery-stage]')).toBeVisible();
    await expect(page.locator('[data-stage-catch-track]')).toBeVisible();
    const playWithTrack = await play.boundingBox();
    expect(Math.abs((playWithTrack?.y ?? 0) - (playBefore?.y ?? 0))).toBeLessThanOrEqual(1);
    await page.locator('[data-stage-catch-track]').click();
    await expect(page.locator('[data-stage-catch-track]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-calm-home] h1')).toHaveText('RadioAtlas');
    const playAfterSave = await play.boundingBox();
    expect(Math.abs((playAfterSave?.y ?? 0) - (playWithTrack?.y ?? 0))).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('the saved find count stays visible in the compact header at phone widths', async ({ page }) => {
  await mockStations(page);
  await installMediaMocks(page);
  const trackHistory = Array.from({ length: 123 }, (_, index) => ({
    id: `counted-find-${index}`,
    stationId: stations[0].stationuuid,
    stationName: stations[0].name,
    track: `Saved song ${index + 1}`,
    timestamp: Date.now() - index * 1000
  }));
  await seedRadioState(page, { trackHistory });
  await page.goto('/?calm=1');
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const count = page.locator('[data-calm-finds-jump] span');
    await expect(count).toHaveText('123');
    const bounds = await count.evaluate((span) => {
      const text = span.getBoundingClientRect();
      const button = span.closest('button')!.getBoundingClientRect();
      return { textLeft: text.left, textRight: text.right, buttonLeft: button.left, buttonRight: button.right, buttonWidth: button.width };
    });
    expect(bounds.buttonWidth).toBeGreaterThanOrEqual(44);
    expect(bounds.textLeft).toBeGreaterThanOrEqual(bounds.buttonLeft);
    expect(bounds.textRight).toBeLessThanOrEqual(bounds.buttonRight);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('Home v2 omits the premature music service selector before any find is saved', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [] });
  await page.goto('/?calm=1');
  await expect(page.locator('[data-calm-home]')).toBeVisible();
  await expect(page.locator('[data-home-service-toggle]')).toHaveCount(0);
  await expect(page.locator('[data-calm-home-services]')).toHaveCount(0);
});
