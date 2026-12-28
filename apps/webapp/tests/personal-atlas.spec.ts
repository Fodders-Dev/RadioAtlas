import { expect, test, type Page } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const saved = (id: string, stationId: string, track: string) => ({
  id, stationId, stationName: stationId === 'atlas-a' ? 'Atlas A' : stationId === 'atlas-b' ? 'Atlas B' : 'Unplaced source',
  track, timestamp: 1_800_000_000_000
});

const openPersonalAtlas = async (page: Page, finds: ReturnType<typeof saved>[], items: unknown[]) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: finds });
  await page.route('**/catalog/points**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items, mappedStations: items.filter((item) => typeof (item as { lat?: unknown }).lat === 'number' && typeof (item as { lon?: unknown }).lon === 'number').length, totalStations: items.length })
  }));
  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: /Глобус|Globe/ }).click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await expect(page.locator('.explorer-map[data-globe-warmup="done"]')).toHaveCount(1, { timeout: 20_000 });
  await page.locator('[data-atlas-mode="personal"]').click();
}

test('personal atlas finds a saved location, shows co-located finds, and never starts audio', async ({ page }) => {
  await openPersonalAtlas(page, [saved('find-a', 'atlas-a', 'Late Train'), saved('find-b', 'atlas-b', 'Blue Hour'), saved('find-c', 'atlas-c', 'Osaka Rain')], [
    { id: 'atlas-a', name: 'Atlas A', country: 'Japan', lat: 35.6, lon: 139.7 },
    { id: 'atlas-b', name: 'Atlas B', country: 'Japan', lat: 35.6, lon: 139.7 },
    { id: 'atlas-c', name: 'Atlas C', country: 'Japan', lat: 34.6, lon: 135.5 }
  ]);

  await expect(page.locator('[data-personal-atlas] [data-find-id]')).toHaveCount(3);
  const firstTrack = page.locator('[data-find-id="find-a"] strong');
  await expect(firstTrack).toBeVisible();
  await expect(page.locator('[data-find-id="find-a"] .personal-atlas-service')).toBeVisible();
  const panelBounds = await page.locator('.explorer-panel').evaluate((panel) => {
    const panelRect = panel.getBoundingClientRect();
    const trackRect = panel.querySelector('[data-find-id="find-a"] strong')?.getBoundingClientRect();
    const actionRect = panel.querySelector('[data-find-id="find-a"] .personal-atlas-service')?.getBoundingClientRect();
    return { top: panelRect.top, bottom: panelRect.bottom, trackTop: trackRect?.top, trackBottom: trackRect?.bottom, actionBottom: actionRect?.bottom };
  });
  expect(panelBounds.trackTop).toBeGreaterThanOrEqual(panelBounds.top);
  expect(panelBounds.trackBottom).toBeLessThanOrEqual(panelBounds.bottom);
  expect(panelBounds.actionBottom).toBeLessThanOrEqual(panelBounds.bottom);
  await page.getByRole('button', { name: /Atlas A/ }).click();
  await expect(page.locator('[data-personal-atlas] [data-find-id]')).toHaveCount(2);
  await expect(page.locator('[data-personal-atlas]')).toContainText('Late Train');
  await expect(page.locator('[data-personal-atlas]')).toContainText('Blue Hour');
  await expect(page.locator('[data-personal-atlas]')).not.toContainText('Osaka Rain');
  await page.getByRole('button', { name: /Все мои находки|All my finds/ }).click();
  await expect(page.locator('[data-personal-atlas] [data-find-id]')).toHaveCount(3);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') ?? null)).toBeNull();
});

test('personal atlas keeps an unlocated find visible and offers a clear empty state', async ({ page }) => {
  await openPersonalAtlas(page, [saved('find-unlocated', 'atlas-unlocated', 'Far Side')], [
    { id: 'atlas-unlocated', name: 'Unplaced source', country: 'Mongolia' },
    { id: 'catalog-located', name: 'Ordinary station', country: 'France', lat: 48.8, lon: 2.3 }
  ]);
  await expect(page.locator('[data-find-id="find-unlocated"]')).toBeVisible();
  await expect(page.locator('[data-find-id="find-unlocated"]')).toHaveAttribute('data-located', 'false');
  await expect(page.locator('[data-find-id="find-unlocated"]')).toContainText(/Монголия|Mongolia/);
  await expect(page.locator('[data-find-id="find-unlocated"] .personal-atlas-map')).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') ?? null)).toBeNull();

  await page.locator('[data-atlas-mode="stations"]').click();
  await page.locator('[data-atlas-mode="personal"]').click();
  await expect(page.locator('[data-find-id="find-unlocated"]')).toBeVisible();
  await expect(page.locator('[data-find-id="find-unlocated"]')).toContainText(/Монголия|Mongolia/);
});

test('an empty listener sees the personal atlas invitation', async ({ page }) => {
  await openPersonalAtlas(page, [], stations.map((station) => ({
    id: station.stationuuid, name: station.name, country: station.country, lat: station.geo_lat, lon: station.geo_long
  })));
  await expect(page.locator('[data-personal-empty]')).toContainText(/Атлас ждёт|atlas is waiting/i);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') ?? null)).toBeNull();
});
