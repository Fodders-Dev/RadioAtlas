import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const base = stations[0];
const richPool = [
  { ...base, stationuuid: 'v2-hero', name: 'Andromeda Net Radio', country: 'Greece', countrycode: 'GR', state: 'Athens', tags: 'oldies, pop' },
  { ...base, stationuuid: 'v2-dnb', name: 'DnBRadio.com', country: 'Germany', countrycode: 'DE', state: 'Berlin', tags: 'dnb, drum and bass' },
  { ...base, stationuuid: 'v2-rock', name: 'Русский Рок', country: 'Russia', countrycode: 'RU', state: 'Moscow', tags: 'rock, russian rock' },
  { ...base, stationuuid: 'v2-hiphop', name: '2000 FM Hip-Hop', country: 'United States', countrycode: 'US', state: '', tags: 'hip hop, rap' },
  { ...base, stationuuid: 'v2-jazz', name: 'Tokyo Jazz Room', country: 'Japan', countrycode: 'JP', state: 'Tokyo', tags: 'jazz, smooth jazz' },
  { ...base, stationuuid: 'v2-ambient', name: 'Nordic Ambient', country: 'Norway', countrycode: 'NO', state: 'Oslo', tags: 'ambient, chillout' },
  { ...base, stationuuid: 'v2-folk', name: 'Oaxaca Tradicional', country: 'Mexico', countrycode: 'MX', state: 'Oaxaca', tags: 'folk, world music' },
  { ...base, stationuuid: 'v2-disco', name: 'Paris Disco Club', country: 'France', countrycode: 'FR', state: 'Paris', tags: 'disco' }
];

test('Home v2: analog vinyl receiver, diverse trio, «Другие три» keeps audio, 1-tap All Genres, and visual captures', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page, { catalogPool: richPool });
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [], favorites: [] });

  await page.goto('/?calm=1');
  const home = page.locator('[data-calm-home]');
  await expect(home).toBeVisible();

  // Deleted legacy Home sections must be absent.
  await expect(page.locator('[data-calm-stories]')).toHaveCount(0);
  await expect(page.locator('[data-calm-lead]')).toHaveCount(0);
  await expect(page.locator('[data-calm-crossroads]')).toHaveCount(0);
  await expect(page.locator('[data-calm-genres]')).toHaveCount(0);
  await expect(page.locator('[data-calm-live-catalog]')).toHaveCount(0);
  await expect(page.locator('[data-calm-around]')).toHaveCount(0);
  await expect(page.locator('[data-calm-home-services]')).toHaveCount(0);
  await expect(page.locator('[data-calm-personal]')).toHaveCount(0);

  // Idle receiver omits bureaucratic «ГОТОВО К ЭФИРУ».
  await expect(page.locator('[data-calm-discovery-stage]')).not.toContainText('ГОТОВО К ЭФИРУ');
  await expect(page.locator('.calm-turntable')).toHaveAttribute('data-arm-engaged', 'false');

  // Capture light phone (idle, top of viewport).
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(250);
  await page.screenshot({ path: '../../output/playwright/home-v2-review/home-390-light.png' });

  // Trio has 3 rows with diverse countries; clicking row info opens source sheet without playing.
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

  // Start playback: tonearm engages & vinyl plays.
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-discovery-stage]')).toHaveAttribute('data-stage-status', 'playing');
  await expect(page.locator('.calm-turntable')).toHaveAttribute('data-arm-engaged', 'true');
  const audioBefore = await page.evaluate(() => document.querySelector('audio')?.getAttribute('src'));
  const queueBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue);

  // «Другие три» swaps only the 3 rows, keeping audio & queue untouched.
  await page.locator('[data-home-other-three]').click();
  const secondIds = await trioRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-home-trio-row')));
  expect(secondIds).not.toEqual(firstIds);
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src'))).toBe(audioBefore);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue)).toEqual(queueBefore);

  // Tablet 834 & Desktop 1440 visual captures (scrolled cleanly to top, playing!).
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: '../../output/playwright/home-v2-review/home-834-tablet.png' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: '../../output/playwright/home-v2-review/home-1440-desktop.png' });

  // 1-tap «Все жанры» opens the genre picker sheet immediately.
  await page.locator('[data-calm-all-genres]').click();
  await expect(page.locator('[data-search-genres-sheet]')).toBeVisible();
  await page.locator('[data-genre-picker-input]').fill('драм-н-бейс');
  await expect(page.locator('[data-genre-option="dnb"]')).toBeVisible();
});

test('Home v2 dark theme (aurora-field) visual capture', async ({ page }) => {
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
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(450);
  await page.screenshot({ path: '../../output/playwright/home-v2-review/home-390-dark.png' });
});
