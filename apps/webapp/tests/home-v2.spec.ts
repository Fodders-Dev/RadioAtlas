import { expect, test, type Page } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const base = stations[0];
const richPool = [
  { ...base, stationuuid: 'v2-hero', name: 'Andromeda Net Radio', country: 'Greece', countrycode: 'GR', state: 'Athens', tags: 'oldies, pop, 80s', geo_lat: 37.98, geo_long: 23.73 },
  { ...base, stationuuid: 'v2-dnb', name: 'DnBRadio.com', country: 'Germany', countrycode: 'DE', state: 'Berlin', tags: 'dnb, drum and bass', geo_lat: 52.52, geo_long: 13.40 },
  { ...base, stationuuid: 'v2-rock', name: 'Русский Рок', country: 'Russia', countrycode: 'RU', state: 'Moscow', tags: 'rock, russian rock, 90s', geo_lat: 55.75, geo_long: 37.62 },
  { ...base, stationuuid: 'v2-hiphop', name: '2000 FM Hip-Hop', country: 'United States', countrycode: 'US', state: 'New York', tags: 'hip hop, rap, 2000s', geo_lat: 40.71, geo_long: -74.01 },
  { ...base, stationuuid: 'v2-jazz', name: 'Tokyo Jazz Room', country: 'Japan', countrycode: 'JP', state: 'Tokyo', tags: 'jazz, smooth jazz', geo_lat: 35.68, geo_long: 139.69 },
  { ...base, stationuuid: 'v2-ambient', name: 'Nordic Ambient', country: 'Norway', countrycode: 'NO', state: 'Oslo', tags: 'ambient, chillout', geo_lat: 59.91, geo_long: 10.75 },
  { ...base, stationuuid: 'v2-folk', name: 'Oaxaca Tradicional', country: 'Mexico', countrycode: 'MX', state: 'Oaxaca', tags: 'folk, world music', geo_lat: 17.07, geo_long: -96.72 },
  { ...base, stationuuid: 'v2-disco', name: 'Paris Disco Club', country: 'France', countrycode: 'FR', state: 'Paris', tags: 'disco, 70s', geo_lat: 48.86, geo_long: 2.35 }
];

const assertStylusOnGroove = async (page: Page, label: string) => {
  const metrics = await page.evaluate(() => {
    const disc = document.querySelector('[data-platter-disc]');
    const tip = document.querySelector('[data-stylus-tip]');
    if (!disc || !tip) return null;
    const d = disc.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const cx = d.left + d.width / 2;
    const cy = d.top + d.height / 2;
    const r = d.width / 2;
    const tx = t.left + t.width / 2;
    const ty = t.top + t.height / 2;
    const dist = Math.hypot(tx - cx, ty - cy);
    return { dist, radius: r, ratio: dist / r };
  });
  expect(metrics, `stylus metrics missing at ${label}`).not.toBeNull();
  expect(metrics!.ratio, `stylus outside grooves at ${label}: ratio=${metrics!.ratio.toFixed(3)}`).toBeGreaterThanOrEqual(0.42);
  expect(metrics!.ratio, `stylus outside grooves at ${label}: ratio=${metrics!.ratio.toFixed(3)}`).toBeLessThanOrEqual(0.94);
};

test('Home Mix: unified turntable stylus math (390/430/1440), rich 9 blocks, «Другие три» keeps audio, and captures', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page, { catalogPool: richPool });
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [], favorites: [] });

  await page.goto('/?calm=1');
  const home = page.locator('[data-calm-home]');
  await expect(home).toBeVisible();

  // Deleted legacy sections stay deleted.
  await expect(page.locator('[data-calm-stories]')).toHaveCount(0);
  await expect(page.locator('[data-calm-lead]')).toHaveCount(0);
  await expect(page.locator('[data-calm-crossroads]')).toHaveCount(0);
  await expect(page.locator('[data-calm-live-catalog]')).toHaveCount(0);
  await expect(page.locator('[data-calm-home-services]')).toHaveCount(0);
  await expect(page.locator('[data-calm-discovery-stage]')).not.toContainText('ГОТОВО К ЭФИРУ');
  await expect(page.locator('.calm-turntable')).toHaveAttribute('data-arm-engaged', 'false');

  // Rich Home blocks are mounted.
  await expect(page.locator('[data-home-trio]')).toBeVisible();
  await expect(page.locator('[data-home-popular]')).toBeVisible();
  await expect(page.locator('[data-home-countries]')).toBeVisible();
  await expect(page.locator('[data-home-genres]')).toBeVisible();
  await expect(page.locator('[data-home-decades]')).toBeVisible();

  // Trio has 3 rows with diverse countries; row info opens source without playing.
  const trioRows = page.locator('[data-home-trio-row]');
  await expect(trioRows).toHaveCount(3);
  const trioCountries = await trioRows.locator('small').evaluateAll((els) =>
    new Set(els.map((el) => (el.textContent || '').split(' · ')[0].trim()).filter(Boolean)).size
  );
  expect(trioCountries).toBeGreaterThanOrEqual(2);
  const firstIds = await trioRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-home-trio-row')));
  await trioRows.first().locator('[data-home-trio-info]').click();
  await expect(page.locator('[data-calm-source]')).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') ?? null)).toBeNull();
  await page.locator('[data-calm-source]').getByRole('button', { name: /Закрыть|Close/ }).click();

  // Start playback: tonearm lands mathematically ON the grooves at 390px, 430px, 1440px.
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-discovery-stage]')).toHaveAttribute('data-stage-status', 'playing');
  await expect(page.locator('.calm-turntable')).toHaveAttribute('data-arm-engaged', 'true');
  await page.waitForTimeout(500);
  await assertStylusOnGroove(page, '390px');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: '../../output/playwright/home-mix-review/home-390-light.png' });

  const audioBefore = await page.evaluate(() => document.querySelector('audio')?.getAttribute('src'));
  const queueBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue);

  // «Другие три» swaps only the 3 rows, keeping audio & queue untouched.
  await page.locator('[data-home-other-three]').click();
  const secondIds = await trioRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-home-trio-row')));
  expect(secondIds).not.toEqual(firstIds);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src'))).toBe(audioBefore);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue)).toEqual(queueBefore);

  // 430px large phone stylus math + no overflow.
  await page.setViewportSize({ width: 430, height: 932 });
  await page.waitForTimeout(250);
  await assertStylusOnGroove(page, '430px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  // 1440px desktop stylus math + full-page visual capture.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await assertStylusOnGroove(page, '1440px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: '../../output/playwright/home-mix-review/home-1440-light.png' });
  await page.screenshot({ path: '../../output/playwright/home-mix-review/home-1440-light-full.png', fullPage: true });

  // Interactive country switch & decade switch keep audio untouched.
  await page.locator('[data-home-countries] .calm-country-pill').nth(1).click();
  await page.locator('[data-home-decades] .calm-decade-key').nth(3).click();
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src'))).toBe(audioBefore);

  // 1-tap «Все жанры» opens the genre picker sheet immediately.
  await page.locator('[data-calm-all-genres]').click();
  await expect(page.locator('[data-search-genres-sheet]')).toBeVisible();
  await page.locator('[data-genre-picker-input]').fill('драм-н-бейс');
  await expect(page.locator('[data-genre-option="dnb"]')).toBeVisible();
});

test('Home Mix dark theme (Nocturne / aurora-field) visual captures at 390px and 1440px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page, { catalogPool: richPool });
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [], favorites: [] });
  await page.addInitScript(() => {
    window.localStorage.setItem('radio:theme-current:v1', JSON.stringify('aurora-field'));
  });
  await page.goto('/?calm=1');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'aurora-field');
  await expect(page.locator('[data-calm-home]')).toBeVisible();
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-discovery-stage]')).toHaveAttribute('data-stage-status', 'playing');
  await page.waitForTimeout(500);
  await assertStylusOnGroove(page, '390px-dark');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: '../../output/playwright/home-mix-review/home-390-dark.png' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await assertStylusOnGroove(page, '1440px-dark');
  await page.screenshot({ path: '../../output/playwright/home-mix-review/home-1440-dark.png' });
});
