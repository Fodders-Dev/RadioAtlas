import { expect, test, type Page } from '@playwright/test';
import { installMediaMocks, mockStations, openLibraryCategory, seedRadioState, stations } from './helpers';

// A03: one typed, personal search across saved stations, finds and playlists.

const [tokyo, osaka, kyoto, sapporo] = stations;

const searchInput = (page: Page) => page.locator('.library-search-input, .library-preview-search input').first();

const seedLibrary = (page: Page) =>
  seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    favorites: [tokyo, osaka],
    recent: [kyoto],
    collections: [{ id: 'col-jazz', name: 'Jazz Den', stationIds: [sapporo.stationuuid] }],
    stationCache: [sapporo]
  });

test.beforeEach(async ({ page }) => {
  await installMediaMocks(page);
  await mockStations(page);
  await page.setViewportSize({ width: 390, height: 844 });
});

test('empty query keeps the tabs; a query filters the library and tags origins', async ({
  page
}) => {
  await seedLibrary(page);
  await page.goto('/?api=/api');
  await expect(searchInput(page)).toBeVisible();

  // Empty query → the normal tab strip is present.
  await expect(page.locator('.library-tab-strip')).toBeVisible();

  // Filter to a single favorite.
  await searchInput(page).fill('tokyo');
  // The tab strip is replaced by the shared typed result list.
  await expect(page.locator('.library-tab-strip')).toHaveCount(0);
  await expect(page.locator('[data-personal-search-results]')).toBeVisible();
  await expect(page.locator('[data-personal-search-result="station"]')).toHaveCount(1);
  await expect(page.locator('[data-personal-search-result="station"]')).toContainText('Tokyo FM');
  await expect(page.locator('[data-personal-search-result="station"]')).toContainText(/Избранное|Favorite/);

  // A collection-only station is tagged with the collection name.
  await searchInput(page).fill('sapporo');
  await expect(page.locator('[data-personal-search-result="station"]')).toContainText('Sapporo City Pop');
  await expect(page.locator('[data-personal-search-result="station"]')).toContainText(/Jazz Den/);

  // Clearing returns the tabs.
  await page.locator('.library-search-clear').click();
  await expect(page.locator('.library-tab-strip')).toBeVisible();
  await expect(searchInput(page)).toBeFocused();
});

test('no match offers "search the catalog" and hands the query to the Search screen', async ({
  page
}) => {
  await seedLibrary(page);
  await page.goto('/?api=/api');
  await expect(searchInput(page)).toBeVisible();

  await searchInput(page).fill('zzznotinlibrary');
  await expect(page.locator('[data-personal-search-results]')).toBeVisible();
  await expect(page.locator('.personal-search-empty')).toContainText(/zzznotinlibrary/);

  await page.getByRole('button', { name: /Искать в каталоге|Search the catalog/ }).click();
  // Lands on the Search screen with the query carried over as the draft.
  await expect(page.locator('#search-hero-input')).toBeVisible();
  await expect(page.locator('#search-hero-input')).toHaveValue('zzznotinlibrary');
});

test('an empty library shows the empty-library notice, not a no-match notice', async ({ page }) => {
  await seedRadioState(page, { activeSection: 'library', libraryTab: 'favorites' });
  await page.goto('/?api=/api');
  await expect(searchInput(page)).toBeVisible();

  await searchInput(page).fill('anything');
  await expect(page.locator('.personal-search-empty')).toContainText(
    /пуста|library is empty/i
  );
});

test('find result reveals its exact record and explicit menu without opening a preferred service', async ({ page }) => {
  const finds = [
    { id: 'find-a', stationId: 'missing-source', stationName: 'Uncached FM', track: 'Sun Song', timestamp: 1_800_000_000_000 },
    { id: 'find-b', stationId: 'missing-source', stationName: 'Uncached FM', track: 'Moon Song', timestamp: 1_800_000_100_000 }
  ];
  await page.addInitScript(() => {
    localStorage.setItem('radio:finds:service:v1', 'spotify');
    const win = window as Window & { __a03OpenCalls?: number };
    win.__a03OpenCalls = 0;
    const originalOpen = window.open.bind(window);
    window.open = (...args) => {
      win.__a03OpenCalls = (win.__a03OpenCalls ?? 0) + 1;
      return originalOpen(...args);
    };
  });
  await seedRadioState(page, { activeSection: 'library', libraryTab: 'favorites', trackHistory: finds });
  await page.goto('/?api=/api');
  await searchInput(page).fill('uncached fm');
  await expect(page.locator('[data-personal-search-result="find"]')).toHaveCount(2);
  await page.locator('[data-personal-search-result="find"][data-personal-search-find-id="find-b"]').click();

  await expect(page.locator('[data-find-row="find-b"]')).toBeVisible();
  await expect(page.locator('[data-find-row="find-b"]')).toContainText('Moon Song');
  await expect(page.locator('[data-find-row="find-a"]')).toBeVisible();
  await expect(page.locator('[data-testid="finds-row-menu"]')).toBeVisible();
  await expect(page.locator('[data-find-open-source]')).toBeVisible();
  await expect(page.locator('[data-find-open-other]')).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { __a03OpenCalls?: number }).__a03OpenCalls)).toBe(0);

  await page.getByRole('button', { name: /Закрыть|Close/ }).last().click();
  await page.locator('[data-finds-search]').fill('sun song');
  await expect(page.locator('[data-find-row="find-a"]')).toBeVisible();
  await expect(page.locator('[data-find-row="find-b"]')).toHaveCount(0);
  await page.getByRole('button', { name: /Вернуться к результатам поиска|Back to search results/ }).click();
  await expect(searchInput(page)).toHaveValue('uncached fm');
  await expect(page.locator('[data-personal-search-result="find"]')).toHaveCount(2);
  await expect(page.locator('[data-personal-search-find-id="find-b"]')).toBeFocused();
});

test('selecting a find while listening preserves the mock player and queue state', async ({ page }) => {
  await page.addInitScript(() => {
    const win = window as Window & { __a03PlayCalls?: number; __a03OpenCalls?: number };
    win.__a03PlayCalls = 0;
    win.__a03OpenCalls = 0;
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      win.__a03PlayCalls = (win.__a03PlayCalls ?? 0) + 1;
      return originalPlay.call(this);
    };
    const originalOpen = window.open.bind(window);
    window.open = (...args) => {
      win.__a03OpenCalls = (win.__a03OpenCalls ?? 0) + 1;
      return originalOpen(...args);
    };
  });
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    favorites: [tokyo],
    trackHistory: [{ id: 'find-live', stationId: 'missing-source', stationName: 'Uncached FM', track: 'Quiet Current', timestamp: 1_800_000_000_000 }]
  });
  await page.goto('/?api=/api');
  await openLibraryCategory(page, 'favorites');
  const stationRow = page.locator('.station-row').filter({ hasText: 'Tokyo FM' }).first();
  await expect(stationRow).toBeVisible();
  await stationRow.locator('.play-btn').click();
  await expect.poll(() => page.locator('audio').first().getAttribute('data-ra-state')).toBe('playing');
  const before = await page.evaluate(() => ({
    plays: (window as Window & { __a03PlayCalls?: number }).__a03PlayCalls,
    source: document.querySelector('audio')?.currentSrc,
    queue: JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue
  }));

  await searchInput(page).fill('quiet current');
  await page.locator('[data-personal-search-result="find"]').click();
  await expect(page.locator('[data-testid="finds-row-menu"]')).toBeVisible();
  await expect.poll(() => page.locator('audio').first().getAttribute('data-ra-state')).toBe('playing');
  const after = await page.evaluate(() => ({
    plays: (window as Window & { __a03PlayCalls?: number }).__a03PlayCalls,
    source: document.querySelector('audio')?.currentSrc,
    queue: JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue,
    opens: (window as Window & { __a03OpenCalls?: number }).__a03OpenCalls
  }));
  expect(after).toEqual({ ...before, opens: 0 });
});

test('calm find selection also leaves a playing mock stream and queue untouched', async ({ page }) => {
  await page.addInitScript(() => {
    const win = window as Window & { __a03PlayCalls?: number; __a03OpenCalls?: number };
    win.__a03PlayCalls = 0;
    win.__a03OpenCalls = 0;
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      win.__a03PlayCalls = (win.__a03PlayCalls ?? 0) + 1;
      return originalPlay.call(this);
    };
    const originalOpen = window.open.bind(window);
    window.open = (...args) => {
      win.__a03OpenCalls = (win.__a03OpenCalls ?? 0) + 1;
      return originalOpen(...args);
    };
  });
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    favorites: [tokyo],
    trackHistory: [{ id: 'calm-live-find', stationId: 'missing-source', stationName: 'Uncached FM', track: 'Quiet Current', timestamp: 1_800_000_000_000 }]
  });
  await page.goto('/?calm=1&api=/api');
  await openLibraryCategory(page, 'favorites');
  const stationRow = page.locator('.station-row').filter({ hasText: 'Tokyo FM' }).first();
  await stationRow.locator('.play-btn').click();
  await expect.poll(() => page.locator('audio').first().getAttribute('data-ra-state')).toBe('playing');
  await page.locator('.calm-library-category-head').getByRole('button', { name: 'Назад' }).click();
  const before = await page.evaluate(() => ({
    plays: (window as Window & { __a03PlayCalls?: number }).__a03PlayCalls,
    source: document.querySelector('audio')?.currentSrc,
    queue: JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue
  }));

  await searchInput(page).fill('quiet current');
  await page.locator('[data-personal-search-result="find"]').click();
  await expect(page.locator('[data-testid="finds-row-menu"]')).toBeVisible();
  await expect.poll(() => page.locator('audio').first().getAttribute('data-ra-state')).toBe('playing');
  const after = await page.evaluate(() => ({
    plays: (window as Window & { __a03PlayCalls?: number }).__a03PlayCalls,
    source: document.querySelector('audio')?.currentSrc,
    queue: JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue,
    opens: (window as Window & { __a03OpenCalls?: number }).__a03OpenCalls
  }));
  expect(after).toEqual({ ...before, opens: 0 });
});

test('calm search reveals a find once, then the Finds search and category changes stay independent', async ({ page }) => {
  const finds = [
    { id: 'calm-find-a', stationId: 'uncached', stationName: 'Quiet Service', track: 'Sun Song', timestamp: 1_800_000_000_000 },
    { id: 'calm-find-b', stationId: 'uncached', stationName: 'Quiet Service', track: 'Moon Song', timestamp: 1_800_000_100_000 }
  ];
  await seedRadioState(page, { activeSection: 'library', libraryTab: 'favorites', trackHistory: finds });
  await page.goto('/?calm=1&api=/api');
  await searchInput(page).fill('quiet service');
  await expect(page.locator('[data-personal-search-result="find"]')).toHaveCount(2);
  await page.locator('[data-personal-search-result="find"][data-personal-search-find-id="calm-find-b"]').click();
  await expect(page.locator('[data-testid="finds-row-menu"]')).toBeVisible();
  await page.getByRole('button', { name: /Закрыть|Close/ }).last().click();

  await page.locator('[data-finds-search]').fill('sun song');
  await expect(page.locator('[data-find-row="calm-find-a"]')).toBeVisible();
  await expect(page.locator('[data-find-row="calm-find-b"]')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Избранное' }).click();
  await page.locator('.library-search-clear').click();
  await page.getByRole('tab', { name: 'Находки' }).click();
  await expect(page.locator('[data-testid="finds-row-menu"]')).toHaveCount(0);
  await expect(page.locator('[data-library-search-selection]')).toHaveCount(0);

  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('button', { name: 'Главная', exact: true }).click();
  await nav.getByRole('button', { name: 'Моё', exact: true }).click();
  await expect(page.locator('[data-library-home]')).toBeVisible();
  await openLibraryCategory(page, 'tracks');
  await expect(page.locator('[data-testid="finds-row-menu"]')).toHaveCount(0);
});

test('an unresolved followed station prevents a false empty-library message', async ({ page }) => {
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    followedStations: [{ stationId: 'not-cached', stationName: 'Lost Follow', country: '' }]
  });
  await page.goto('/?api=/api');
  await searchInput(page).fill('no result');
  await expect(page.locator('.personal-search-empty')).toContainText(/Ничего не найдено|Nothing matches/);
  await expect(page.locator('.personal-search-empty')).not.toContainText(/медиатека .*пуста|library is empty/i);
});

test('legacy station play keeps the queue built from only matching stations in result order', async ({ page }) => {
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    favorites: [tokyo, osaka],
    collections: [{ id: 'japan-mix', name: 'Japan Mix', stationIds: [tokyo.stationuuid, osaka.stationuuid] }],
    trackHistory: [{ id: 'japan-find', stationId: 'missing', stationName: 'Japan FM', track: 'Quiet Japan', timestamp: 1_800_000_000_000 }]
  });
  await page.goto('/?api=/api');
  await searchInput(page).fill('japan');
  await expect(page.locator('[data-personal-search-result="station"]')).toHaveCount(2);
  await expect(page.locator('[data-personal-search-result="find"]')).toHaveCount(1);
  await expect(page.locator('[data-personal-search-result="playlist"]')).toHaveCount(1);
  await page.locator('[data-personal-search-result="station"]').first().click();
  const expectedStationIds = [tokyo.stationuuid, osaka.stationuuid];
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue?.items?.map((station: { stationuuid: string }) => station.stationuuid) ?? [])).toEqual(expectedStationIds);
  const queue = await page.evaluate(() => JSON.parse(localStorage.getItem('radio:player:v2') || '{}').queue);
  expect(queue.sourceId).toBe('library-search');
});

test('empty and unresolved playlists remain searchable and open their detail without playing', async ({ page }) => {
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    collections: [
      { id: 'empty-night', name: 'Night Sketches', stationIds: [] },
      { id: 'lost-stations', name: 'Lost Stations', stationIds: ['not-cached'] }
    ]
  });
  await page.goto('/?api=/api');
  await searchInput(page).fill('night sketch');
  await expect(page.locator('[data-personal-search-result="playlist"]')).toHaveCount(1);
  await page.locator('[data-personal-search-result="playlist"]').click();
  await expect(page.locator('[data-library-collection-detail]')).toContainText('Night Sketches');
  await expect(page.locator('[data-library-collection-detail]')).toContainText(/Станций: 0|Stations: 0/);
  await page.getByRole('tab', { name: 'Избранное' }).click();
  await expect(page.locator('[data-library-collection-detail]')).toHaveCount(0);
  await expect(page.locator('[data-personal-search-playlist-id="empty-night"]')).toBeVisible();
  await page.locator('[data-personal-search-playlist-id="empty-night"]').click();
  await expect(page.locator('[data-library-collection-detail]')).toContainText('Night Sketches');
  await expect(page.getByRole('button', { name: /Вернуться к результатам поиска|Back to search results/ })).toBeVisible();
  await page.getByRole('button', { name: /Вернуться к результатам поиска|Back to search results/ }).click();
  await expect(searchInput(page)).toHaveValue('night sketch');
  await expect(page.locator('[data-personal-search-playlist-id="empty-night"]')).toBeFocused();

  await searchInput(page).fill('lost stations');
  await expect(page.locator('[data-personal-search-result="playlist"]')).toHaveCount(1);
  await expect(page.locator('[data-personal-search-result="playlist"]')).toContainText('Lost Stations');
});

test('calm playlist return restores the exact result and keeps its query', async ({ page }) => {
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'favorites',
    collections: [{ id: 'calm-empty', name: 'Calm Night', stationIds: [] }]
  });
  await page.goto('/?calm=1&api=/api');
  await searchInput(page).fill('calm night');
  const result = page.locator('[data-personal-search-playlist-id="calm-empty"]');
  await expect(result).toBeVisible();
  await result.click();
  await expect(page.locator('[data-library-collection-detail]')).toContainText('Calm Night');
  await page.getByRole('button', { name: /Вернуться к результатам поиска|Back to search results/ }).click();
  await expect(searchInput(page)).toHaveValue('calm night');
  await expect(page.locator('[data-personal-search-playlist-id="calm-empty"]')).toBeFocused();
});
