import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations, waitForAnimationsToSettle } from './helpers';

test('the sleeve keeps a long station, true place, track save and thumb controls readable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await installMediaMocks(page);
  await mockStations(page);

  const sleeveStation = {
    ...stations[0],
    name: 'LA KEBUENA 105.9 FM105.9 FM — La estación de todo México',
    state: 'Los Angeles',
    country: 'United States Of America',
    countrycode: 'US',
    tags: 'regional mexican,latin'
  };
  await seedRadioState(page, {
    activeSection: 'feed',
    queue: [sleeveStation],
    queueCurrentIndex: 0,
    queueSourceId: 'discovery-feed',
    queueSourceLabel: 'Discovery',
    stationCache: [sleeveStation]
  });
  await page.goto('/?calm=1');
  await waitForAnimationsToSettle(page, '.station-feed-overlay');

  const card = page.locator('.station-feed-card-content[data-focus="true"]');
  await expect(card.locator('.station-feed-card-name')).toHaveText('LA KEBUENA 105.9 FM — La estación de todo México');
  await expect(card.locator('.calm-place-link')).toContainText('Los Angeles, США');
  await expect(card.locator('.calm-slide-genre')).toBeVisible();

  await card.locator('[data-feed-action="play"]').click();

  const trackSave = card.locator('[data-feed-action="capture"]');
  await expect(trackSave).toBeEnabled();
  await expect(trackSave).toHaveAttribute('aria-pressed', 'false');
  const stationFavorite = card.locator('[data-feed-action="favorite"]');
  await expect(stationFavorite).toHaveAttribute('aria-pressed', 'false');
  await expect(card.locator('.calm-slide-track strong')).toHaveText('Mock Song');
  await trackSave.click();
  await expect(trackSave).toHaveAttribute('aria-pressed', 'true');
  await expect(stationFavorite).toHaveAttribute('aria-pressed', 'false');
  await expect(card.locator('.calm-slide-track strong')).toHaveText('Mock Song');

  const boxes = await page.evaluate(() => {
    const root = document.querySelector('.station-feed-overlay')!.getBoundingClientRect();
    const controls = [...document.querySelectorAll<HTMLElement>(
      '.station-feed-card-content[data-focus="true"] [data-feed-action="play"], .station-feed-card-content[data-focus="true"] [data-feed-action="favorite"], .station-feed-card-content[data-focus="true"] [data-feed-action="capture"]'
    )].map((control) => {
      const box = control.getBoundingClientRect();
      return { width: box.width, height: box.height, left: box.left, right: box.right };
    });
    return { width: root.width, controls };
  });
  expect(boxes.width).toBe(320);
  expect(boxes.controls).toHaveLength(3);
  for (const box of boxes.controls) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(boxes.width);
  }
});
