import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const eveningTimestamp = (daysAgo: number, hour = 21) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 30, 0, 0);
  return d.getTime();
};

const jpElectronicStation = {
  ...stations[0],
  stationuuid: 'lira-jp-elec-1',
  name: 'Tokyo Synth Radio',
  country: 'Japan',
  countrycode: 'JP',
  state: 'Tokyo',
  tags: 'electronic, synthwave'
};

const krStation = {
  ...stations[1],
  stationuuid: 'lira-kr-elec-1',
  name: 'Seoul Wave FM',
  country: 'South Korea',
  countrycode: 'KR',
  state: 'Seoul',
  tags: 'electronic, indie'
};

test('Lira opens with a verified 3-evening streak observation and sends listeningPattern to /ai/chat', async ({ page }) => {
  await mockStations(page);
  await installMediaMocks(page);

  const trackHistory = [
    { id: 'lh-1', stationId: jpElectronicStation.stationuuid, stationName: jpElectronicStation.name, track: 'Fishmans — Night Cruising', timestamp: eveningTimestamp(2, 21) },
    { id: 'lh-2', stationId: jpElectronicStation.stationuuid, stationName: jpElectronicStation.name, track: 'Cornelius — Point', timestamp: eveningTimestamp(1, 22) },
    { id: 'lh-3', stationId: jpElectronicStation.stationuuid, stationName: jpElectronicStation.name, track: 'Haruomi Hosono — Sports Men', timestamp: eveningTimestamp(0, 19) }
  ];

  await seedRadioState(page, {
    trackHistory,
    stationCache: [jpElectronicStation, krStation],
    favorites: [jpElectronicStation]
  });

  const posted: Array<{ message: string; userTaste?: { listeningPattern?: string } }> = [];
  await page.route('**/ai/chat**', async (route) => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Давай послушаем, что сейчас в Сеуле.',
        stations: [{ ...krStation, tags: ['electronic', 'indie'] }],
        actions: [{ kind: 'none' }]
      })
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Лира', exact: true }).click();

  const chat = page.locator('[data-chat-sheet]');
  const insight = chat.locator('[data-lira-insight="genre-country-streak"]');
  await expect(insight).toBeVisible();
  await expect(insight).toContainText('3 вечера подряд');
  await expect(insight).toContainText('японских электронных станций');
  await expect(insight).toContainText('Сеуле');

  await page.screenshot({ path: '../../output/playwright/lira-review/lira-insight-390.png' });

  // Tablet width screenshot & hit-target check
  await page.setViewportSize({ width: 834, height: 1112 });
  await expect(insight).toBeVisible();
  await page.screenshot({ path: '../../output/playwright/lira-review/lira-insight-834.png' });

  // Narrow phone (320px) overflow & touch targets check
  await page.setViewportSize({ width: 320, height: 568 });
  const layout320 = await page.evaluate(() => {
    const sheet = document.querySelector('[data-chat-sheet]')!;
    const selectors = ['[data-lira-quiet-toggle]', '[data-lira-insight-action]', '[data-lira-insight-quiet]'];
    const sizes = selectors.map((sel) => {
      const el = sheet.querySelector<HTMLElement>(sel);
      if (!el) return { sel, missing: true, w: 0, h: 0 };
      const r = el.getBoundingClientRect();
      return { sel, missing: false, w: r.width, h: r.height };
    });
    return {
      overflow: sheet.scrollWidth > sheet.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1,
      sizes
    };
  });
  expect(layout320.overflow).toBe(false);
  for (const s of layout320.sizes) {
    expect(s.missing, `${s.sel} should exist`).toBe(false);
    expect(s.h, `${s.sel} height >= 44px`).toBeGreaterThanOrEqual(44);
    expect(s.w, `${s.sel} width >= 44px`).toBeGreaterThanOrEqual(44);
  }

  // Action click sends Seoul query + verified listeningPattern
  await page.setViewportSize({ width: 390, height: 844 });
  await chat.locator('[data-lira-insight-action]').click();
  await expect(chat.getByText('Давай послушаем, что сейчас в Сеуле.', { exact: true })).toBeVisible();
  expect(posted).toHaveLength(1);
  expect(posted[0].message).toContain('Сеул');
  expect(posted[0].userTaste?.listeningPattern).toContain('3 вечера подряд');
});

test('Lira never fabricates listening insights when history is empty', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, { trackHistory: [] });

  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Лира', exact: true }).click();

  const chat = page.locator('[data-chat-sheet]');
  await expect(chat.locator('[data-chat-opening]')).toBeVisible();
  await expect(chat.locator('[data-lira-insight]')).toHaveCount(0);
  await expect(chat.locator('[data-chat-opening-card]').first()).toBeVisible();
  await expect(chat.locator('[data-chat-prompts]')).toBeVisible();
});

test('Lira quiet mode hides proactive suggestions, persists across reload, and still allows manual chat', async ({ page }) => {
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page, {
    trackHistory: [
      { id: 'q-1', stationId: jpElectronicStation.stationuuid, stationName: jpElectronicStation.name, track: 'T1', timestamp: eveningTimestamp(2, 21) },
      { id: 'q-2', stationId: jpElectronicStation.stationuuid, stationName: jpElectronicStation.name, track: 'T2', timestamp: eveningTimestamp(1, 21) },
      { id: 'q-3', stationId: jpElectronicStation.stationuuid, stationName: jpElectronicStation.name, track: 'T3', timestamp: eveningTimestamp(0, 21) }
    ],
    stationCache: [jpElectronicStation, krStation]
  });

  await page.route('**/ai/chat**', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Отвечаю коротко, как ты попросил.',
        stations: [],
        actions: [{ kind: 'none' }]
      })
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?calm=1');
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Лира', exact: true }).click();

  const chat = page.locator('[data-chat-sheet]');
  const quietToggle = chat.locator('[data-lira-quiet-toggle]');
  await expect(chat.locator('[data-lira-insight]')).toBeVisible();

  await quietToggle.click();
  await expect(chat).toHaveAttribute('data-lira-quiet', 'true');
  await expect(quietToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(chat.locator('[data-lira-quiet-panel]')).toBeVisible();
  await expect(chat.locator('[data-lira-insight]')).toHaveCount(0);
  await expect(chat.locator('[data-chat-opening-card]')).toHaveCount(0);
  await expect(chat.locator('[data-chat-prompts]')).toHaveCount(0);

  await page.screenshot({ path: '../../output/playwright/lira-review/lira-quiet-390.png' });

  // Dark theme desktop check
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    document.documentElement.dataset.themeMode = 'dark';
  });
  await expect(chat.locator('[data-lira-quiet-panel]')).toBeVisible();
  await page.screenshot({ path: '../../output/playwright/lira-review/lira-quiet-dark-1440.png' });

  // Reload and confirm quiet mode persists
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Лира', exact: true }).click();
  await expect(chat).toHaveAttribute('data-lira-quiet', 'true');
  await expect(chat.locator('[data-lira-quiet-panel]')).toBeVisible();
  await expect(chat.locator('[data-chat-prompts]')).toHaveCount(0);

  // Manual message still works while quiet mode keeps suggestions hidden
  await chat.getByRole('textbox').fill('Просто скажи привет');
  await chat.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(chat.getByText('Отвечаю коротко, как ты попросил.', { exact: true })).toBeVisible();
  await expect(chat.locator('[data-chat-prompts]')).toHaveCount(0);

  // Toggle back off restores prompt chips
  await quietToggle.click();
  await expect(chat).not.toHaveAttribute('data-lira-quiet', 'true');
  await expect(chat.locator('[data-chat-prompts]')).toBeVisible();
});
