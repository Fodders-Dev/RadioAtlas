import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const tokyo = stations.find((s) => s.country === 'Japan') ?? stations[0];
const brazil = stations.find((s) => s.country === 'Brazil') ?? stations[1];
const extraWorld = [
  { id: 'uk-ldn', name: 'Soho Air', country: 'United Kingdom', state: 'London', lat: 51.51, lon: -0.13, genre: 'electronic' },
  { id: 'us-nyc', name: 'Hudson Jazz', country: 'United States', state: 'New York', lat: 40.71, lon: -74.01, genre: 'jazz' },
  { id: 'au-syd', name: 'Harbour Wave', country: 'Australia', state: 'Sydney', lat: -33.87, lon: 151.21, genre: 'chill' },
  { id: 'ke-nbo', name: 'Rift Beat', country: 'Kenya', state: 'Nairobi', lat: -1.29, lon: 36.82, genre: 'world' }
];

test('living Globe shows Night Earth, glowing personal beacons, local city time, and Surprise flight without auto-playing', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, {
    trackHistory: [
      { id: 'f-jp', stationId: tokyo.stationuuid, stationName: tokyo.name, track: 'Night Cruising', timestamp: Date.now() - 10 * 86_400_000 },
      { id: 'f-br', stationId: brazil.stationuuid, stationName: brazil.name, track: 'Samba Dusk', timestamp: Date.now() - 4 * 86_400_000 }
    ]
  });

  const allPoints = [
    ...stations.map((s) => ({ id: s.stationuuid, lat: s.geo_lat, lon: s.geo_long, country: s.country, state: s.state, name: s.name })),
    ...extraWorld
  ];
  await page.route('**/catalog/points**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: allPoints, mappedStations: allPoints.length, totalStations: allPoints.length })
    })
  );
  await page.route('**/catalog/stations/**', (route) => {
    const id = decodeURIComponent(route.request().url().split('/catalog/stations/')[1].split(/[?#]/)[0]);
    const base = stations.find((s) => s.stationuuid === id);
    const extra = extraWorld.find((p) => p.id === id);
    const item = base ?? (extra ? { ...stations[0], stationuuid: extra.id, name: extra.name, country: extra.country, state: extra.state, geo_lat: extra.lat, geo_long: extra.lon } : null);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ item }) });
  });

  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: /Глобус|Globe/ }).click();
  const explorer = page.locator('[data-globe-explorer]');
  await expect(explorer).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  const mapEl = page.locator('.explorer-map');
  await expect(mapEl).toHaveAttribute('data-globe-warmup', 'done', { timeout: 20_000 });
  await expect(mapEl).toHaveAttribute('data-night-earth', 'true');
  await expect(mapEl).toHaveAttribute('data-personal-beacons', '2');

  // Switch to World to capture the full day/night sphere with personal beacons.
  await page.locator('.explorer-world').click();
  await expect.poll(() => mapEl.getAttribute('data-camera')).toBe('idle');
  await page.waitForTimeout(300);
  await page.screenshot({ path: '../../output/playwright/goal-review/globe-living-390.png' });

  // Jump to Japan and select Tokyo station -> live local time appears while audio remains silent.
  await page.locator('.explorer-country-switch').click();
  await page.locator('.calm-country-options button', { hasText: 'Japan' }).click();
  await expect(page.locator('.explorer-title strong')).toHaveText('Japan');
  await page.locator('.explorer-row').first().locator('.explorer-row-name').click();

  const clock = page.locator('[data-globe-local-clock]');
  await expect(clock).toBeVisible();
  await expect(clock.locator('strong')).toHaveText(/~?\d{2}:\d{2}/);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null)).toBeNull();

  // Check panel settles compact at 140px and Surprise button doesn't overlap clock.
  await expect.poll(() => page.locator('.explorer-panel').evaluate((el) => Math.round(el.getBoundingClientRect().height))).toBe(140);
  const geometry = await page.evaluate(() => {
    const clk = document.querySelector('[data-globe-local-clock]')!.getBoundingClientRect();
    const surprise = document.querySelector('[data-globe-surprise]')!.getBoundingClientRect();
    return {
      surpriseW: surprise.width,
      surpriseH: surprise.height,
      overlap: !(clk.right + 4 <= surprise.left || clk.left >= surprise.right + 4)
    };
  });
  expect(geometry.surpriseW).toBeGreaterThanOrEqual(44);
  expect(geometry.surpriseH).toBeGreaterThanOrEqual(44);
  expect(geometry.overlap).toBe(false);

  // Tap «Удиви меня» -> flies to an unfamiliar destination without starting audio.
  const previousStation = await page.locator('[data-selected-station]').getAttribute('data-selected-station');
  const movesBefore = Number(await mapEl.getAttribute('data-moves'));
  await page.locator('[data-globe-surprise]').click();
  await expect.poll(async () => Number(await mapEl.getAttribute('data-moves'))).toBeGreaterThan(movesBefore);
  await expect.poll(() => page.locator('[data-selected-station]').getAttribute('data-selected-station')).not.toBe(previousStation);
  await expect(clock).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null)).toBeNull();
  await page.waitForTimeout(300);
  await page.screenshot({ path: '../../output/playwright/goal-review/globe-living-surprise-390.png' });

  // Explicit Play starts the surprised station's audio stream.
  await page.locator('[data-selected-play]').click();
  await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('audio')?.getAttribute('src')))).toBe(true);

  // Desktop view of the living Night Earth sphere with dock active.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() =>
    page.evaluate(() => {
      const stage = document.querySelector('.explorer-stage')?.getBoundingClientRect();
      const canvas = document.querySelector('.explorer-map canvas')?.getBoundingClientRect();
      return Boolean(stage && canvas && Math.abs(stage.width - canvas.width) < 2 && Math.abs(stage.height - canvas.height) < 2);
    })
  ).toBe(true);
  await page.locator('.explorer-world').click();
  await expect.poll(() => mapEl.getAttribute('data-camera')).toBe('idle');
  await page.waitForTimeout(800);
  const desktopClearance = await page.evaluate(() => {
    const surprise = document.querySelector('[data-globe-surprise]')!.getBoundingClientRect();
    const dock = document.querySelector('[data-calm-player]')?.getBoundingClientRect();
    return {
      surpriseBottom: surprise.bottom,
      dockTop: dock?.top ?? Infinity
    };
  });
  expect(desktopClearance.surpriseBottom, 'desktop Surprise button must clear the floating player dock').toBeLessThanOrEqual(desktopClearance.dockTop - 4);
  await page.screenshot({ path: '../../output/playwright/goal-review/globe-living-1440.png' });
});

test('living Globe renders bright daylight on the sunlit hemisphere at fixed noon and midnight UTC', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [] });

  const allPoints = [
    ...stations.map((s) => ({ id: s.stationuuid, lat: s.geo_lat, lon: s.geo_long, country: s.country, state: s.state, name: s.name })),
    ...extraWorld
  ];
  await page.route('**/catalog/points**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: allPoints, mappedStations: allPoints.length, totalStations: allPoints.length })
    })
  );

  for (const [label, iso] of [
    ['noon', '2026-06-21T12:00:00Z'],
    ['midnight', '2026-06-21T00:00:00Z']
  ] as const) {
    await page.clock.install({ time: new Date(iso) });
    await page.goto('/?calm=1');
    await page.locator('.app-navigation-desktop').getByRole('button', { name: /Глобус|Globe/ }).click();
    const explorer = page.locator('[data-globe-explorer]');
    await expect(explorer).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    const mapEl = page.locator('.explorer-map');
    await expect(mapEl).toHaveAttribute('data-globe-warmup', 'done', { timeout: 20_000 });
    await page.locator('.explorer-world').click();
    await expect.poll(() => mapEl.getAttribute('data-camera')).toBe('idle');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `../../output/playwright/stage2-review/globe-fixed-${label}-1440.png` });
    await page.clock.runFor(0);
    // Recreate page context behavior cleanly by navigating away before reinstalling clock
    if (label === 'noon') {
      await page.goto('about:blank');
    }
  }
});
