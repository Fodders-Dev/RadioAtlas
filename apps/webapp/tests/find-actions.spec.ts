import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState } from './helpers';

test('find service controls start compact and can be expanded before a default is chosen', async ({ page }) => {
  const now = Date.now();
  await page.setViewportSize({ width: 390, height: 844 });
  await installMediaMocks(page);
  await mockStations(page);
  await seedRadioState(page, {
    activeSection: 'library', libraryTab: 'tracks',
    trackHistory: [{ id: 'find-a', stationId: 'station-0', stationName: 'Radio Paradise', track: 'Artist - Track', timestamp: now }]
  });
  await page.goto('/?api=/api&glass=full');
  await expect(page.locator('[data-finds-search]')).toBeVisible({ timeout: 15_000 });
  const toggle = page.locator('[data-finds-service-toggle]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-finds-default-service]')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 720 });
  const toggleBox = await toggle.boundingBox();
  expect(toggleBox, 'the compact service control must remain measurable at 320px').not.toBeNull();
  expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(320);
  const arrowBox = await toggle.locator('svg').boundingBox();
  expect(arrowBox, 'the service chevron must remain measurable at 320px').not.toBeNull();
  expect(arrowBox!.x + arrowBox!.width).toBeLessThanOrEqual(toggleBox!.x + toggleBox!.width);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-finds-default-service]')).toHaveCount(7);
  await page.locator('[data-finds-default-service="spotify"]').click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-finds-default-service]')).toHaveCount(0);
});

test('sharing a find composes its track, station, and live link; cancelling does not copy or navigate', async ({ page }) => {
  const now = Date.now();
  await page.setViewportSize({ width: 390, height: 844 });
  await installMediaMocks(page);
  await mockStations(page);
  await seedRadioState(page, {
    activeSection: 'library', libraryTab: 'tracks',
    trackHistory: [{ id: 'find-share', stationId: 'station-0', stationName: 'Radio Paradise', track: 'Artist - Track', timestamp: now }]
  });
  await page.goto('/?api=/api&glass=full');
  await expect(page.locator('[data-finds-search]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    const state = window as unknown as { __share?: unknown; __copied: number; __opened: string[] };
    state.__share = undefined;
    state.__copied = 0;
    state.__opened = [];
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: unknown) => { state.__share = data; throw new DOMException('cancelled', 'AbortError'); }
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { state.__copied += 1; } }
    });
    window.open = ((url?: string | URL) => {
      state.__opened.push(String(url));
      return null;
    }) as typeof window.open;
  });
  await page.locator('[data-find-more]').first().click();
  await page.locator('[data-find-share]').click();
  const shared = await page.evaluate(() => (window as unknown as { __share: { title: string; text: string; url: string } }).__share);
  expect(shared.title).toContain('Artist - Track');
  expect(shared.title).toContain('Radio Paradise');
  expect(shared.text).toContain('Radio Paradise');
  expect(shared.url).toContain('station_station-0');
  const fallback = await page.evaluate(() => {
    const state = window as unknown as { __copied: number; __opened: string[] };
    return { copied: state.__copied, opened: state.__opened };
  });
  expect(fallback).toEqual({ copied: 0, opened: [] });
  await expect(page.locator('.library-inline-toast')).toHaveCount(0);
});
