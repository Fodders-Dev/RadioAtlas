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

test('home service selector folds before selection and remains available on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page);
  await page.addInitScript(() => {
    const state = window as Window & { __homeOpenedLinkCount?: number };
    state.__homeOpenedLinkCount = 0;
    window.open = ((..._args: Parameters<typeof window.open>) => {
      state.__homeOpenedLinkCount = (state.__homeOpenedLinkCount ?? 0) + 1;
      return null;
    }) as typeof window.open;
  });
  await page.goto('/?calm=1');

  const selector = page.locator('[data-home-service-toggle]');
  const chips = page.locator('.calm-home-services-chips [data-home-default-service]');
  await expect(selector).toHaveText('Выбрать сервис');
  await expect(selector).toHaveAttribute('aria-expanded', 'false');
  await expect(chips).toHaveCount(0);

  const selectorWithinCard = await selector.evaluate((button) => {
    const buttonBox = button.getBoundingClientRect();
    const cardBox = button.closest('[data-calm-home-services]')!.getBoundingClientRect();
    const chevronBox = button.querySelector('svg')!.getBoundingClientRect();
    return {
      insideCard: buttonBox.left >= cardBox.left && buttonBox.right <= cardBox.right,
      chevronInsideButton: chevronBox.left >= buttonBox.left && chevronBox.right <= buttonBox.right
    };
  });
  expect(selectorWithinCard).toEqual({ insideCard: true, chevronInsideButton: true });

  await selector.click();
  await expect(selector).toHaveAttribute('aria-expanded', 'true');
  await expect(chips).toHaveCount(7);
  await chips.first().click();
  await expect(selector).toHaveAttribute('aria-expanded', 'false');
  await expect(chips).toHaveCount(0);
  const locationAfterChoice = page.url();
  const openedLinks = await page.evaluate(() => (window as Window & { __homeOpenedLinkCount?: number }).__homeOpenedLinkCount ?? 0);
  expect(openedLinks).toBe(0);

  await selector.click();
  await expect(selector).toHaveAttribute('aria-expanded', 'true');
  await expect(chips).toHaveCount(7);
  expect(page.url()).toBe(locationAfterChoice);
  await expect(page.locator('.app-shell-v2')).toHaveAttribute('data-active-section', 'home');
});
