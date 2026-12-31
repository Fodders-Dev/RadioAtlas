import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

test('desktop Globe keeps the globe and first station rows in separate usable columns', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page);
  await page.route('**/catalog/points**', (route) => route.fulfill({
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
  }));

  await page.goto('/?calm=1');
  await page.locator('.app-navigation-desktop').getByRole('button', { name: /Глобус|Globe/ }).click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await expect(page.locator('.explorer-map[data-globe-warmup="done"]')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator('.explorer-row')).toHaveCount(4);

  const layout = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null;
    };
    const panel = document.querySelector('.explorer-panel')!.getBoundingClientRect();
    const rows = [...document.querySelectorAll<HTMLElement>('.explorer-row')].slice(0, 4).map((row) => {
      const rect = row.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, visible: rect.height > 0 && getComputedStyle(row).display !== 'none' };
    });
    return { stage: box('.explorer-stage'), panel: box('.explorer-panel'), rows, panelTop: panel.top, panelBottom: panel.bottom };
  });
  expect(layout.stage).not.toBeNull();
  expect(layout.panel).not.toBeNull();
  expect(layout.stage!.right).toBeLessThan(layout.panel!.left);
  expect(layout.rows).toHaveLength(4);
  expect(layout.rows.every((row) => row.visible && row.top >= layout.panelTop && row.bottom <= layout.panelBottom)).toBe(true);

  const globe = page.locator('.explorer-map');
  const mapFillsStage = () => page.evaluate(() => {
    const stage = document.querySelector('.explorer-stage')?.getBoundingClientRect();
    const canvas = document.querySelector('.explorer-map canvas')?.getBoundingClientRect();
    return Boolean(stage && canvas && Math.abs(stage.width - canvas.width) < 2 && Math.abs(stage.height - canvas.height) < 2);
  });
  await expect.poll(() => globe.getAttribute('data-zoom')).not.toBeNull();
  const countryZoom = Number(await globe.getAttribute('data-zoom'));
  await page.getByRole('button', { name: /^(Весь мир|World)$/ }).click();
  await expect.poll(async () => Number(await globe.getAttribute('data-zoom'))).toBeLessThan(countryZoom);
  const worldZoom = Number(await globe.getAttribute('data-zoom'));
  expect(worldZoom).toBeGreaterThan(0.8);
  expect(worldZoom).toBeLessThan(2.7);

  await page.setViewportSize({ width: 834, height: 1112 });
  await expect.poll(mapFillsStage).toBe(true);
  await expect.poll(async () => Number(await globe.getAttribute('data-zoom'))).toBeLessThan(worldZoom);
  await expect.poll(async () => Number(await globe.getAttribute('data-zoom'))).toBeGreaterThan(1.2);
  const tabletWorldZoom = Number(await globe.getAttribute('data-zoom'));
  expect(tabletWorldZoom).toBeLessThan(2.7);

  await page.getByRole('button', { name: /Приблизить|zoom in/i }).click();
  await expect.poll(async () => Number(await globe.getAttribute('data-zoom'))).toBeGreaterThan(tabletWorldZoom);
  const handZoom = Number(await globe.getAttribute('data-zoom'));
  await page.setViewportSize({ width: 820, height: 1112 });
  await expect.poll(mapFillsStage).toBe(true);
  await expect.poll(async () => Math.abs(Number(await globe.getAttribute('data-zoom')) - handZoom)).toBeLessThan(0.05);
});
