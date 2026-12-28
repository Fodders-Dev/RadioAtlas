import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const MS_PER_DAY = 86_400_000;

test('Home memory card recalls a real saved find, starts its station, stays stable on capture, and jumps to the Globe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);

  const tokyoStation = stations.find((s) => s.country === 'Japan') ?? stations[0];
  const otherStation = stations.find((s) => s.country !== tokyoStation.country) ?? stations[1];
  const now = Date.now();
  const trackHistory = [
    ...Array.from({ length: 7 }, (_, i) => ({
      id: `mem-tokyo-${i}`,
      stationId: tokyoStation.stationuuid,
      stationName: tokyoStation.name,
      track: i === 0 ? 'Fishmans — Night Cruising' : `Tokyo Find ${i + 1}`,
      timestamp: now - (12 + i) * MS_PER_DAY
    })),
    {
      id: 'mem-recent',
      stationId: otherStation.stationuuid,
      stationName: otherStation.name,
      track: 'Fresh Minute Track',
      timestamp: now - 5 * 60_000
    }
  ];

  await seedRadioState(page, {
    trackHistory,
    favorites: [tokyoStation]
  });
  await page.route('**/catalog/points**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: stations.map((s) => ({
          id: s.stationuuid,
          lat: s.geo_lat,
          lon: s.geo_long,
          country: s.country,
          state: s.state,
          name: s.name
        })),
        mappedStations: stations.length,
        totalStations: stations.length
      })
    })
  );
  await page.route('**/catalog/stations/**', (route) => {
    const id = decodeURIComponent(route.request().url().split('/catalog/stations/')[1].split(/[?#]/)[0]);
    const item = stations.find((s) => s.stationuuid === id) || null;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ item }) });
  });

  await page.goto('/?calm=1');

  const card = page.locator('[data-home-memory]');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-memory-station', tokyoStation.stationuuid);
  await expect(card).toContainText('🇯🇵');
  await expect(card).toContainText(/дней назад|дня назад|день назад|days ago/);
  await expect(card).toContainText(/Fishmans — Night Cruising|Tokyo Find/);
  await expect(card).toContainText(/7 находок|7 finds/);

  // Check overflow and touch targets across core widths.
  for (const width of [320, 390, 834, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 740 : width === 1440 ? 900 : 844 });
    const check = await page.evaluate(() => {
      const cardEl = document.querySelector('[data-home-memory]')!;
      const small = [...cardEl.querySelectorAll<HTMLElement>('button')]
        .map((b) => [b.textContent?.trim(), b.getBoundingClientRect().width, b.getBoundingClientRect().height] as const)
        .filter(([, w, h]) => w < 44 || h < 44);
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        small
      };
    });
    expect(check.overflow, `no horizontal overflow at ${width}px`).toBe(false);
    expect(check.small, `memory card touch targets >= 44px at ${width}px`).toEqual([]);
    if (width === 320 || width === 390 || width === 1440) {
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `../../output/playwright/goal-review/home-memory-${width}.png` });
    }
  }

  // Dark theme visual proof at 390px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme-mode', 'dark');
    document.documentElement.setAttribute('data-theme', 'aurora-field');
  });
  await page.waitForTimeout(100);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '../../output/playwright/goal-review/home-memory-390-dark.png' });
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-theme-mode');
    document.documentElement.removeAttribute('data-theme');
  });

  // Explicit play from memory card tunes that exact station.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const cardDocY = () => card.evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
  const memoryBeforeY = await cardDocY();
  await page.locator('[data-home-memory-play]').click();
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null)).toBe(tokyoStation.url_resolved);
  await expect(card).toHaveAttribute('data-memory-playing', 'true');

  // Saving a track on Home never shifts the memory card in the document.
  await expect(page.locator('[data-stage-catch-track]')).toBeVisible();
  await page.locator('[data-stage-catch-track]').click();
  const memoryAfterY = await cardDocY();
  expect(Math.abs(memoryAfterY - memoryBeforeY)).toBeLessThanOrEqual(1);

  // Globe button opens the station on the map without interrupting audio.
  await page.locator('[data-home-memory-globe]').click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await expect(page.locator('[data-selected-station]')).toHaveAttribute('data-selected-station', tokyoStation.stationuuid);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null)).toBe(tokyoStation.url_resolved);
});

test('Home hides memory card when the listener has no saved finds yet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [] });
  await page.goto('/?calm=1');
  await expect(page.locator('[data-calm-home]')).toBeVisible();
  await expect(page.locator('[data-home-memory]')).toHaveCount(0);
});
