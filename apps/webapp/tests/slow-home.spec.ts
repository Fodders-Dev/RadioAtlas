import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

test('slow Home start offers an explicit next station after four seconds and only advances on tap', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  const queue = stations.slice(0, 5);
  await seedRadioState(page, { queue, queueCurrentIndex: 0, stationCache: queue });
  await page.goto('/?calm=1');
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-player]')).toHaveAttribute('data-status', 'playing');
  await page.evaluate(() => {
    let calls = 0;
    HTMLMediaElement.prototype.play = function () {
      calls += 1;
      if (calls === 1) return new Promise(() => {});
      this.setAttribute('data-ra-state', 'playing');
      this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    };
  });

  await page.locator('[data-stage-next]').click();
  const stage = page.locator('[data-calm-discovery-stage]');
  await expect(stage).toHaveAttribute('data-calm-air', 'buffering');
  await expect(stage).toHaveAttribute('data-calm-offer', queue[1].stationuuid);
  await expect(page.locator('[data-stage-slow-next]')).toHaveCount(0);
  await page.waitForTimeout(4200);
  await expect(stage).toHaveAttribute('data-calm-offer', queue[1].stationuuid);
  const slowNext = page.locator('[data-stage-slow-next]');
  await expect(slowNext).toBeVisible();
  await expect(slowNext).toHaveAttribute('aria-label', new RegExp(queue[2].name));
  await slowNext.click();
  await expect(stage).toHaveAttribute('data-calm-offer', queue[2].stationuuid);
  await expect(stage).toHaveAttribute('data-calm-air', 'on');
  await expect(page.locator('[data-stage-slow-next]')).toHaveCount(0);
});

test('Home offers the following station immediately after a failed first connection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page);
  await page.goto('/?calm=1');
  const stage = page.locator('[data-calm-discovery-stage]');
  const failedStation = await stage.getAttribute('data-calm-offer');
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = function () {
      return Promise.reject(new DOMException('mock stream refused', 'NotAllowedError'));
    };
  });
  await page.locator('[data-stage-play]').click();
  await expect(stage).toHaveAttribute('data-calm-air', 'error');
  await expect(page.locator('[data-stage-slow-next]')).toBeVisible();
  await expect(stage).toHaveAttribute('data-calm-offer', failedStation!);
  const offeredStation = await page.locator('[data-stage-slow-next]').getAttribute('aria-label');
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = function () {
      this.setAttribute('data-ra-state', 'playing');
      this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    };
  });
  await page.locator('[data-stage-slow-next]').click();
  await expect(stage).not.toHaveAttribute('data-calm-offer', failedStation!);
  await expect(stage).toHaveAttribute('data-calm-air', 'on');
  await expect(page.locator('[data-stage-slow-next]')).toHaveCount(0);
  expect(offeredStation).toContain('Другой эфир');
});
