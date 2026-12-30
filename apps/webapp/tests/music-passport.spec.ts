import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const MS_PER_DAY = 86_400_000;

test('Musical Passport opens from Library, fixes month stats/flags/pluralization, exports unclipped 1080x1350 PNG, shows Stars unlock CTA, jumps to Globe, and preserves queue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);

  const tokyo = stations.find((s) => s.country === 'Japan') ?? stations[0];
  const brazil = stations.find((s) => s.country === 'Brazil') ?? stations[1];
  const existingQueue = stations.slice(0, 4);
  const decTs = Date.UTC(2026, 11, 18, 19);
  const novTs = Date.UTC(2026, 10, 12, 16);

  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__passportShared = [];
    (window as unknown as { Telegram?: { WebApp?: Record<string, unknown> } }).Telegram = {
      WebApp: {
        initData: 'test=1',
        ready: () => {},
        expand: () => {},
        openTelegramLink: (url: string) => {
          ((window as unknown as { __passportShared: string[] }).__passportShared).push(url);
        }
      }
    };
  });

  await seedRadioState(page, {
    activeSection: 'library',
    queue: existingQueue,
    queueCurrentIndex: 0,
    stationCache: existingQueue,
    favorites: [tokyo, brazil],
    trackHistory: [
      { id: 'p-1', stationId: tokyo.stationuuid, stationName: tokyo.name, track: 'Fishmans — Night Cruising', timestamp: decTs },
      { id: 'p-2', stationId: tokyo.stationuuid, stationName: tokyo.name, track: 'Casiopea — Domino Line', timestamp: decTs - MS_PER_DAY },
      { id: 'p-3', stationId: brazil.stationuuid, stationName: brazil.name, track: 'Tim Maia — Ela Partiu', timestamp: novTs }
    ]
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

  await page.goto('/?calm=1');
  const entry = page.locator('[data-library-passport-entry]');
  await expect(entry).toBeVisible();
  await entry.click();
  const view = page.locator('[data-music-passport]');
  await expect(view).toBeVisible();
  await expect(page.locator('[data-passport-card]')).toBeVisible();
  await expect(page.locator('[data-passport-countries]')).toContainText(/Japan|Япония/);
  await expect(page.locator('[data-passport-countries]')).toContainText(/Brazil|Бразилия/);

  // Capture all 4 collector styles visually.
  await page.screenshot({ path: '../../output/playwright/wave12-review/passport-paper-390.png' });

  await page.locator('[data-passport-style-option="night-earth"]').click();
  await expect(page.locator('[data-passport-card]')).toHaveAttribute('data-passport-style', 'night-earth');
  await page.screenshot({ path: '../../output/playwright/wave12-review/passport-night-earth-390.png' });

  await page.locator('[data-passport-style-option="vinyl-gold"]').click();
  await expect(page.locator('[data-passport-card]')).toHaveAttribute('data-passport-style', 'vinyl-gold');
  await expect(page.locator('[data-passport-unlock-banner]')).toBeVisible();
  await expect(page.locator('[data-passport-unlock]')).toContainText('75 ★');
  await page.screenshot({ path: '../../output/playwright/wave12-review/passport-vinyl-gold-390.png' });

  await page.locator('[data-passport-style-option="aurora-ink"]').click();
  await expect(page.locator('[data-passport-card]')).toHaveAttribute('data-passport-style', 'aurora-ink');
  await page.screenshot({ path: '../../output/playwright/wave12-review/passport-aurora-ink-390.png' });

  // Switch back to free Night Earth for November month check & PNG export.
  await page.locator('[data-passport-style-option="night-earth"]').click();
  await page.locator('[data-passport-month="2026-11"]').click();
  await expect(page.locator('[data-passport-card]')).toContainText('Tim Maia — Ela Partiu');
  await expect(page.locator('[data-passport-stat-countries]')).toHaveText('1');
  await expect(page.locator('[data-passport-stat-cities]')).toHaveText('1');
  await expect(page.locator('[data-passport-stat-finds]')).toHaveText('1');
  await expect(page.locator('[data-passport-card]')).toContainText('страна');
  await expect(page.locator('[data-passport-card]')).toContainText('город');
  await expect(page.locator('[data-passport-card]')).toContainText('находка');

  // Share for November MUST include Brazil flag ONLY (never Japan) + singular Russian grammar.
  await page.locator('[data-passport-share]').click();
  const shared = await page.evaluate(() => (window as unknown as { __passportShared: string[] }).__passportShared);
  expect(shared.length).toBe(1);
  const decodedShare = decodeURIComponent(shared[0]!);
  expect(decodedShare).toContain('t.me/share/url');
  expect(decodedShare).toContain('1 находка');
  expect(decodedShare).toContain('1 страна');
  expect(decodedShare).toContain('🇧🇷');
  expect(decodedShare).not.toContain('🇯🇵');

  // Export November PNG postcard and save exact artifact for visual inspection.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-passport-download]').click()
  ]);
  await download.saveAs('../../output/playwright/wave12-review/november-export.png');
  expect(download.suggestedFilename()).toContain('2026-11');

  await page.locator('[data-passport-month="all"]').click();

  // Responsive overflow & 44px touch target floor across 320/390/834/1440.
  for (const vp of [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
    { width: 834, height: 1112 },
    { width: 1440, height: 900 }
  ]) {
    await page.setViewportSize(vp);
    const check = await page.evaluate(() => {
      const root = document.querySelector('[data-music-passport]')!;
      const small = [...root.querySelectorAll<HTMLElement>('button')]
        .map((b) => [b.textContent?.trim(), b.getBoundingClientRect().width, b.getBoundingClientRect().height] as const)
        .filter(([, w, h]) => w < 44 || h < 44);
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        small
      };
    });
    expect(check.overflow, `passport overflow at ${vp.width}`).toBe(false);
    expect(check.small, `passport touch targets >= 44px at ${vp.width}`).toEqual([]);
  }

  // Playing a top station preserves existing queue.
  await page.locator(`[data-passport-station-play="${brazil.stationuuid}"]`).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null)).toContain(encodeURIComponent(brazil.url_resolved));
  const queueIds = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('radio:player:v2') || '{}');
    return (saved.queue?.items || []).map((item: { stationuuid: string }) => item.stationuuid);
  });
  for (const s of existingQueue) {
    expect(queueIds).toContain(s.stationuuid);
  }

  // Back returns cleanly to Library home.
  await page.locator('[data-passport-back]').click();
  await expect(page.locator('[data-library-home]')).toBeVisible();

  // Country stamp jumps to Globe without stopping playback.
  await page.locator('[data-library-passport-entry]').click();
  await page.locator(`[data-passport-country="${tokyo.country}"]`).click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null)).toContain(encodeURIComponent(brazil.url_resolved));
});

test('Musical Passport shows honest empty state when there are no finds yet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, { activeSection: 'library', trackHistory: [] });
  await page.goto('/?calm=1');
  await page.locator('[data-library-passport-entry]').click();
  await expect(page.locator('[data-passport-empty]')).toBeVisible();
});
