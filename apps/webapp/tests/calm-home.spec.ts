import { expect, test, type Page, type Route } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations, waitForAnimationsToSettle } from './helpers';

// The calm Home v2 in the A4 «Журнал» composition: one analog turntable receiver,
// three diverse stations right beside/under it, 1-tap «Все жанры», sources that
// open on the Globe, and finds that never rebuild the screen.

const start = async (page: Page) => {
  await mockStations(page);
  await installMediaMocks(page);
  await seedRadioState(page);
};
const layout = (page: Page) => page.evaluate(() => ({
  offer: document.querySelector('[data-calm-offer]')?.getAttribute('data-calm-offer'),
  sections: ['[data-calm-discovery-stage]', '[data-home-trio]'].map((selector) => {
    const el = document.querySelector(selector);
    return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : -1;
  }),
  width: document.documentElement.scrollWidth,
  viewport: window.innerWidth
}));
const audioSrc = (page: Page) => page.locator('audio').first().getAttribute('src');

// A catalogue big enough to page and inspect on the Globe.
const catalogue = Array.from({ length: 70 }, (_, index) => ({
  ...stations[index % stations.length],
  stationuuid: 'atlas-' + index,
  name: 'Atlas fixture ' + index,
  tags: index < 35 ? 'jazz,ambient' : 'electronic,house',
  country: index < 35 ? 'Germany' : 'Country ' + Math.floor(index / 2),
  countrycode: index < 35 ? 'DE' : 'FR',
  url: 'https://stream.example.com/atlas-' + index,
  url_resolved: 'https://stream.example.com/atlas-' + index,
  geo_lat: 50 + (index % 10) / 10,
  geo_long: 10 + (index % 10) / 10
}));
const everything = [...catalogue, ...stations];

const richCatalogue = async (page: Page) => {
  await mockStations(page, { summaryHandler: route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      generatedAt: 1789000000000, counts: { stations: 82, countries: 12, languages: 3, genres: 4 },
      catalogPool: everything, freshSignals: stations, searchLaunch: catalogue,
      sponsored: [], countrySpotlight: null, genreSpotlight: null,
      aroundTheWorld: { label: 'Japan', stations: stations.filter(s => s.country === 'Japan') },
      moodRails: []
    })
  }) });
  await page.route('**/catalog/stations/**', route => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() || '');
    const item = everything.find(s => s.stationuuid === id) || null;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ item }) });
  });
  await page.route('**/catalog/points**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({
    items: everything.map(s => ({ id: s.stationuuid, lat: s.geo_lat, lon: s.geo_long, country: s.country, state: s.state, name: s.name })),
    mappedStations: everything.length, totalStations: everything.length
  }) }));
  await page.route('**/catalog/search**', (route: Route) => {
    const params = new URL(route.request().url()).searchParams;
    const pool = everything.filter(s => (!params.get('country') || s.country === params.get('country')) && (!params.get('tag') || s.tags.includes(params.get('tag')!)));
    const cursor = Number(params.get('cursor') || 0), limit = Number(params.get('limit') || 30);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({
      items: pool.slice(cursor, cursor + limit), total: pool.length,
      nextCursor: cursor + limit < pool.length ? String(cursor + limit) : null,
      facets: { countries: [...new Set(everything.map(s => s.country))], tags: [], languages: [] }
    }) });
  });
  await installMediaMocks(page);
};

for (const width of [320, 390, 411]) for (const theme of ['journal', 'aurora-field']) {
  test(`calm ${width} ${theme}: play and capture keep Home in place`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await start(page);
    if (theme !== 'journal') await page.addInitScript(id => localStorage.setItem('radio:theme-current:v1', JSON.stringify(id)), theme);
    // A denied clipboard must still leave the find in the real library store.
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } }));
    await page.goto('/?calm=1');
    await expect(page.locator('[data-calm-home]')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('[data-calm-player]')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await waitForAnimationsToSettle(page, '.app-screen-frame');
    const before = await layout(page);
    expect(before.width).toBeLessThanOrEqual(before.viewport);
    const trioRows = page.locator('[data-home-trio-row]');
    await expect(trioRows).toHaveCount(3);
    const trioIds = await trioRows.evaluateAll(rows => rows.map(row => row.getAttribute('data-home-trio-row')));
    expect(new Set(trioIds).size).toBe(3);
    expect(trioIds).not.toContain(before.offer);
    await page.locator('[data-stage-play]').click();
    const dock = page.locator('[data-calm-player]');
    await expect(dock).toHaveAttribute('data-status', 'playing');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue?.items?.map((station: { stationuuid: string }) => station.stationuuid) || [])).not.toEqual([]);
    const mainQueue = await page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue?.items?.map((station: { stationuuid: string }) => station.stationuuid) || []);
    expect(mainQueue.length).toBeGreaterThan(0);
    expect(new Set(mainQueue).size).toBe(mainQueue.length);
    await expect(dock.locator('.calm-capture')).toBeVisible();
    // On mobile, the live track bar appears below the transport controls once
    // metadata arrives; capturing a find must cause zero layout shift anywhere.
    const playingLayout = await layout(page);
    expect(playingLayout.offer).toBe(before.offer);
    expect(playingLayout.sections[0]).toBe(before.sections[0]);
    expect(playingLayout.width).toBeLessThanOrEqual(playingLayout.viewport);
    // This is a UI-state mock. It does not prove audio progression on iPhone.
    const source = await audioSrc(page);
    await dock.locator('.calm-capture').click();
    await expect(dock.locator('.calm-capture')).toHaveAttribute('aria-pressed', 'true');
    // Mutation: removing copyTrack() from the capture handler must fail here.
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('radio:library:v2') || '{}').trackHistory?.length || 0)).toBe(1);
    const find = await page.evaluate(() => JSON.parse(localStorage.getItem('radio:library:v2') || '{}').trackHistory[0]);
    expect(find.stationId).toBe(before.offer);
    expect(find.track).toBeTruthy();
    expect(find.timestamp).toBeGreaterThan(0);
    expect(await layout(page)).toEqual(playingLayout);
    expect(await audioSrc(page)).toBe(source);
    await expect(dock).toHaveAttribute('data-status', 'playing');
    const geometry = await dock.evaluate(el => {
      const box = el.getBoundingClientRect();
      const nav = document.querySelector('.app-navigation-mobile')!.getBoundingClientRect();
      return { height: box.height, bottom: box.bottom, navTop: nav.top, targets: [...el.querySelectorAll('button')].map(b => [b.getBoundingClientRect().width, b.getBoundingClientRect().height]) };
    });
    expect(geometry.height).toBeLessThanOrEqual(82);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.navTop);
    for (const [w, h] of geometry.targets) { expect(w).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
    // Every visible Home control clears the touch floor.
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.calm-home button')].filter(b => b.offsetParent).map(b => [b.getAttribute('aria-label') || b.textContent?.trim().slice(0, 30), b.getBoundingClientRect().width, b.getBoundingClientRect().height] as const).filter(([, w, h]) => w < 44 || h < 44));
    expect(small).toEqual([]);
    await page.screenshot({ path: `../../output/playwright/calm/real-${width}-${theme}.png` });
    await dock.getByRole('button', { name: 'Пауза', exact: true }).click();
    await expect(dock.locator('[data-live="true"]')).toHaveCount(0);
    const findsJump = page.locator('[data-calm-finds-jump]');
    await expect(findsJump).toBeVisible();
    await expect(findsJump).toContainText('1');
    await findsJump.click();
    await expect(page.locator('.app-shell-v2')).toHaveAttribute('data-active-section', 'library');
  });
}

test('trio rows play from play button while info opens source sheet without playing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.goto('/?calm=1');
  const row = page.locator('[data-home-trio-row]').first();
  const play = row.locator('[data-home-trio-play]');
  const info = row.locator('[data-home-trio-info]');
  await expect(play).toBeVisible();
  await expect(info).toBeVisible();
  const geometry = await row.evaluate((el) => {
    const play = el.querySelector<HTMLElement>('[data-home-trio-play]')!.getBoundingClientRect();
    const info = el.querySelector<HTMLElement>('[data-home-trio-info]')!.getBoundingClientRect();
    return { playWidth: play.width, playHeight: play.height, infoWidth: info.width, infoHeight: info.height, scrollWidth: document.documentElement.scrollWidth, viewport: window.innerWidth };
  });
  expect(geometry.playWidth).toBeGreaterThanOrEqual(44);
  expect(geometry.playHeight).toBeGreaterThanOrEqual(44);
  expect(geometry.infoWidth).toBeGreaterThanOrEqual(44);
  expect(geometry.infoHeight).toBeGreaterThanOrEqual(44);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewport);

  await play.press('Enter');
  const dock = page.locator('[data-calm-player]');
  await expect(dock).toHaveAttribute('data-status', 'playing');
  await expect(page.locator('[data-calm-source]')).toHaveCount(0);
  const source = await audioSrc(page);
  await play.press('Space');
  await expect(dock).toHaveAttribute('data-status', 'paused');
  await play.press('Enter');
  await expect(dock).toHaveAttribute('data-status', 'playing');
  await info.click();
  await expect(page.locator('[data-calm-source]')).toBeVisible();
  await expect(dock).toHaveAttribute('data-status', 'playing');
  expect(await audioSrc(page)).toBe(source);
  await page.locator('[data-calm-source]').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(page.locator('[data-calm-source]')).toHaveCount(0);
  await expect(dock).toHaveAttribute('data-status', 'playing');
});

test('discovery stage exposes buffering and failed streams as retryable air', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  // A pending play is the only state that earns the connecting caption.
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { return new Promise(() => {}); };
  });
  await page.goto('/?calm=1');
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-discovery-stage]')).toHaveAttribute('data-calm-air', 'buffering');
  await expect(page.locator('[data-stage-play]')).toHaveAttribute('aria-disabled', 'true');
});

test('discovery stage exposes a failed stream as retryable air', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.addInitScript(() => {
    let attempts = 0;
    HTMLMediaElement.prototype.play = function () {
      attempts += 1;
      (window as typeof window & { __calmPlayAttempts?: number }).__calmPlayAttempts = attempts;
      if (attempts === 1) {
        this.dispatchEvent(new Event('error'));
        return Promise.reject(new Error('mock stream failure'));
      }
      this.setAttribute('data-ra-state', 'playing');
      this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    };
  });
  await page.goto('/?calm=1');
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-player]')).toHaveAttribute('data-status', 'error');
  await expect(page.locator('[data-calm-discovery-stage]')).toHaveAttribute('data-calm-air', 'error');
  await expect(page.locator('[data-stage-play]')).toHaveAttribute('aria-label', /Повторить/);
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-player]')).toHaveAttribute('data-status', 'playing');
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __calmPlayAttempts?: number }).__calmPlayAttempts)).toBe(2);
});

test('1024 Home places turntable and trio side-by-side without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await richCatalogue(page);
  await seedRadioState(page, { stationCache: catalogue });
  await page.goto('/?calm=1');

  await expect(page.locator('.calm-home-stage-grid')).toBeVisible();
  const geometry = await page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>('.calm-home-stage-grid')!;
    const stage = document.querySelector<HTMLElement>('[data-calm-discovery-stage]')!.getBoundingClientRect();
    const side = document.querySelector<HTMLElement>('.calm-home-side')!.getBoundingClientRect();
    return {
      cols: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      stageRight: stage.right,
      sideLeft: side.left,
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth
    };
  });
  expect(geometry.cols).toBe(2);
  expect(geometry.sideLeft).toBeGreaterThanOrEqual(geometry.stageRight - 2);
  expect(geometry.width).toBeLessThanOrEqual(geometry.viewport);
});

test('restored station opens the feed without starting playback, from the mini player and from the nav', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page); await installMediaMocks(page);
  await seedRadioState(page, { queue: [stations[0]], queueCurrentIndex: 0, stationCache: [stations[0]] });
  await page.goto('/?calm=1');
  const dock = page.locator('[data-calm-player]');
  await expect(dock).toBeVisible();
  await expect(dock.locator('[data-live="true"]')).toHaveCount(0);
  await expect(dock.locator('.calm-capture')).toHaveCount(0);
  await dock.locator('.calm-mini-info').click();
  await expect(page.locator('.station-feed-overlay')).toHaveAttribute('data-feed-player', 'true');
  await expect(page.locator('.station-feed-card').first()).toHaveAttribute('data-feed-station', stations[0].stationuuid);
  await expect(page.locator('.station-feed-card-content[data-focus="true"] .calm-feed-status')).toHaveAttribute('data-status', 'paused');
  await expect(page.locator('.app-shell-v2')).toHaveAttribute('data-winamp-expanded', 'false');
  await expect(dock).toHaveCount(0);
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Главная', exact: true }).click();
  // The global «Лента» destination resumes the compatible paused visit.
  await page.locator('.app-navigation-mobile').getByRole('button', { name: /Лента|Feed/ }).click();
  await expect(page.locator('.station-feed-card').first()).toHaveAttribute('data-feed-station', stations[0].stationuuid);
  await expect(page.locator('.station-feed-card-content[data-focus="true"] .calm-feed-status')).toHaveAttribute('data-status', 'paused');
  expect(await page.locator('.calm-feed-status[data-status="playing"]').count()).toBe(0);
});

test('feed player captures, keeps the shared sleep timer and switches by deliberate paging', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await start(page);
  await page.goto('/?calm=1'); await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-player]')).toHaveAttribute('data-status', 'playing');
  const source = await audioSrc(page);
  await page.locator('.calm-mini-info').click();
  const feed = page.locator('.station-feed-overlay');
  await expect(feed).toBeVisible();
  await waitForAnimationsToSettle(page, '.station-feed-overlay');
  expect(await audioSrc(page)).toBe(source);
  const first = page.locator('.station-feed-card').first();
  await expect(first.locator('.calm-feed-status')).toHaveAttribute('data-status', 'playing');
  await expect(first.locator('.calm-feed-track')).toHaveAttribute('data-feed-track', 'live');
  await first.locator('[data-feed-action="capture"]').click();
  await expect(first.locator('[data-feed-action="capture"]')).toHaveAttribute('aria-pressed', 'true');
  // The timer lives on the rail and opens its OWN compact sheet; the nav stays
  // on screen under the calm Feed (a section, not a modal).
  await expect(page.locator('.app-navigation-mobile')).toBeVisible();
  const activeCard = () => page.locator('.station-feed-card-content[data-focus="true"]');
  await activeCard().locator('[data-feed-action="timer"]').click();
  const timer = page.locator('[data-calm-timer]');
  await expect(timer).toBeVisible();
  await timer.locator('[data-calm-timer-preset="15"]').click();
  await expect(timer).toHaveCount(0);
  await expect(activeCard().locator('[data-feed-action="timer"]')).toHaveAttribute('data-minutes', /^14:/);
  // Volume and the rest of the tray stay behind «ещё».
  await activeCard().locator('[data-feed-action="expand"]').click();
  const tools = page.locator('.feed-player-tools');
  await expect(tools).toBeVisible();
  await tools.getByRole('slider').focus(); await page.keyboard.press('ArrowLeft');
  expect(await audioSrc(page)).toBe(source);
  // REC-1 (docs/CLAUDE-UI-COMPLETION-PLAN-2026-09-13.md): «Записать эфир» hands
  // THIS tray's station to the bot's /record flow (`start=rec_`, never
  // `startapp`), and leaving for the bot plays and switches nothing. Outside
  // Telegram the deep link goes through window.open, stubbed here.
  await page.evaluate(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((url: string | URL) => { (window as unknown as { __opened: string[] }).__opened.push(String(url)); return null; }) as typeof window.open;
  });
  const trayStation = await page.evaluate(() => document.querySelector('.station-feed-card-content[data-focus="true"]')?.closest('[data-feed-station]')?.getAttribute('data-feed-station'));
  expect(trayStation).toBeTruthy();
  await tools.locator('[data-feed-record]').click();
  expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([`https://t.me/radioatlas_e2e_bot?start=rec_${trayStation}`]);
  expect(await audioSrc(page)).toBe(source);
  await expect(activeCard()).toHaveCount(1);
  await page.screenshot({ path: '../../output/playwright/calm/feed-tools.png' });
  await tools.locator('.feed-tools-close').click();
  await expect(tools).toHaveCount(0);
  await page.screenshot({ path: '../../output/playwright/calm/feed-player.png' });
  // The real pager path: a deliberate step from the rail settles and starts card 1.
  await activeCard().locator('[data-feed-action="next"]').click();
  await expect.poll(() => audioSrc(page)).not.toBe(source);
  await expect(page.locator('.station-feed-card-content[data-focus="true"] .calm-feed-status')).toHaveAttribute('data-status', 'playing');
  expect(await page.locator('.station-feed-next').count(), 'no second «Дальше» control under the calm Feed').toBe(0);
  expect(await page.locator('.station-feed-close').isVisible().catch(() => false), 'no close cross under the calm Feed').toBe(false);
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Главная', exact: true }).click();
  await expect(page.locator('[data-calm-player]')).toHaveAttribute('data-status', 'playing');
  await page.locator('.calm-mini-info').click();
  await activeCard().locator('[data-feed-action="timer"]').click();
  await expect(timer.locator('[data-calm-timer-preset="15"]')).toHaveAttribute('aria-pressed', 'true');
  await timer.locator('[data-calm-timer-stop]').click();
  await expect(timer).toHaveCount(0);
  await expect(activeCard().locator('[data-feed-action="timer"]')).toHaveAttribute('data-minutes', '');
});

test('source sheet from trio favorites station and opens it on the Globe without changing the air', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await richCatalogue(page);
  await seedRadioState(page, { stationCache: catalogue });
  await page.goto('/?calm=1');
  await expect(page.locator('[data-calm-home]')).toBeVisible();
  await page.locator('[data-stage-play]').click();
  await expect(page.locator('[data-calm-player]')).toHaveAttribute('data-status', 'playing');
  const source = await audioSrc(page);

  const row = page.locator('[data-home-trio-row]').first();
  const rowId = (await row.getAttribute('data-home-trio-row'))!;
  await row.locator('[data-home-trio-info]').click();
  const sourceSheet = page.locator(`[data-calm-source="${rowId}"]`);
  await expect(sourceSheet).toBeVisible();
  await expect(sourceSheet.locator('[data-source-favorite]')).toHaveAttribute('aria-pressed', 'false');
  await sourceSheet.locator('[data-source-favorite]').click();
  await expect(sourceSheet.locator('[data-source-favorite]')).toHaveAttribute('aria-pressed', 'true');
  await sourceSheet.locator('[data-source-map]').click();
  await expect(page.locator('.app-shell-v2')).toHaveAttribute('data-active-section', 'globe');
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await expect(page.locator('[data-selected-station]')).toHaveAttribute('data-selected-station', rowId);
  expect(await audioSrc(page)).toBe(source);
});

test('an explicit Classic stays Classic in the calm preview; only «never chose» opens on «Журнал»', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.goto('/?calm=1');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'journal');
  // Theme Studio: pick Classic through the real UI, not by writing storage.
  await page.locator('.calm-journal-heading').getByRole('button', { name: 'Оформление', exact: true }).click();
  const studio = page.locator('[data-theme-studio]');
  await expect(studio).toBeVisible();
  await studio.locator('[data-theme-card="classic"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('radio:theme-chosen:v1'))).toBe('true');
  await page.reload();
  await expect(page.locator('[data-calm-home]')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic');
});

test('journal shell: outline nav, «Все жанры» opens genre picker, «Моё» and «Поиск» wear the journal head', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await richCatalogue(page);
  await seedRadioState(page, { stationCache: catalogue });
  await page.goto('/?calm=1');
  await expect(page.locator('[data-calm-home]')).toBeVisible();

  // Five outline icons (four sections + Лира's spark); the active item carries
  // the mock's dot below its label, so state is not colour alone.
  await expect(page.locator('.app-navigation-mobile svg[data-nav-outline]')).toHaveCount(5);
  const activeDot = await page.locator('.app-navigation-mobile .mobile-nav-item.active').evaluate((el) => getComputedStyle(el, '::after').width);
  expect(activeDot).toBe('3px');

  // «Все жанры» → genre picker sheet; selecting a genre opens Search without playing audio.
  await page.locator('[data-calm-all-genres]').click();
  const genresSheet = page.locator('[data-search-genres-sheet]');
  await expect(genresSheet).toBeVisible();
  await genresSheet.locator('[data-genre-option="jazz"]').click();
  await expect(page.locator('[data-calm-search]')).toBeVisible();
  // No playback has happened in this test, so there may be no <audio> at all.
  expect(await page.evaluate(() => document.querySelector('audio')?.getAttribute('src') || null), 'browsing never starts sound').toBeNull();
  await page.locator('[data-calm-search-home]').click();
  await expect(page.locator('[data-calm-home]')).toBeVisible();

  // «Моё»: personal overview with settings and account, then its real categories.
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Моё', exact: true }).click();
  const libraryHead = page.locator('.library-preview-header');
  await expect(libraryHead).toBeVisible();
  await expect(libraryHead.locator('h1')).toHaveText('Моё');
  await expect(page.locator('.app-topbar-v2')).toBeHidden();
  await expect(libraryHead.getByRole('button', { name: 'Аккаунт и синхронизация' })).toBeVisible();
  await libraryHead.getByRole('button', { name: 'Настройки' }).click();
  await expect(page.locator('.settings-sheet')).toBeVisible();
  await page.locator('.settings-sheet-head .chip').click();
  await expect(page.locator('.settings-sheet')).toBeHidden();
  await page.locator('.library-preview-find').click();
  await expect(page.locator('[role="tabpanel"]').filter({ visible: true }).first()).toBeVisible();

  // «Поиск» from Home: the same head, a way back home, no classic topbar.
  await page.locator('.app-navigation-mobile').getByRole('button', { name: 'Главная', exact: true }).click();
  await page.locator('.calm-home [data-calm-search-trigger]').click();
  await expect(page.locator('[data-calm-search] h1')).toHaveText('Поиск');
  await expect(page.locator('.app-topbar-v2')).toBeHidden();
  await page.locator('[data-calm-search-home]').click();
  await expect(page.locator('[data-calm-home]')).toBeVisible();
});
