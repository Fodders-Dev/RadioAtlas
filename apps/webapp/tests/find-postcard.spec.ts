import { expect, test, type Page } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const find = {
  id: 'postcard-find-1',
  stationId: stations[0].stationuuid,
  stationName: stations[0].name,
  track: 'Nujabes — Feather',
  timestamp: 1_782_000_000_000
};

const openLibrary = async (
  page: Page,
  trackHistory = [find],
  viewport = { width: 390, height: 844 },
  collections: { id: string; name: string; stationIds: string[] }[] = []
) => {
  await page.setViewportSize(viewport);
  await installMediaMocks(page);
  await mockStations(page);
  await seedRadioState(page, {
    activeSection: 'library',
    libraryTab: 'collections',
    queue: stations.slice(2, 4),
    queueCurrentIndex: 0,
    queueSourceId: 'postcard-seed',
    queueSourceLabel: 'Postcard queue',
    stationCache: stations.slice(0, 4),
    collections,
    trackHistory
  });
  await page.addInitScript(() => {
    (window as Window & { __openedUrls?: string[] }).__openedUrls = [];
    window.open = ((url?: string | URL) => {
      (window as Window & { __openedUrls?: string[] }).__openedUrls?.push(String(url));
      return null;
    }) as typeof window.open;
  });
  await page.goto('/?calm=1');
  await expect(page.locator('[data-library-home]')).toBeVisible({ timeout: 15_000 });
};

const queueSnapshot = (page: Page) => page.evaluate(() => {
  const player = JSON.parse(localStorage.getItem('radio:player:v2') || '{}');
  return { items: player.queue?.items?.map((item: { stationuuid: string }) => item.stationuuid), index: player.queue?.currentIndex, source: player.queue?.sourceId };
});

test.describe('find postcard on My library', () => {
  test('empty library has no fabricated postcard; the first find gets an all finds entry', async ({ page }) => {
    await openLibrary(page, []);
    await expect(page.locator('[data-find-postcard]')).toHaveCount(0);
    await expect(page.locator('.library-preview-find')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Новый плейлист|Create playlist/ })).toHaveCount(1);
    await page.getByRole('button', { name: /Новый плейлист|Create playlist/ }).click();
    await expect(page.getByRole('textbox', { name: /Название плейлиста|Playlist name/ })).toBeVisible();
    await page.getByRole('button', { name: /Отмена|Cancel/ }).click();
    await page.locator('.library-preview-find').click();
    await expect(page.locator('[data-finds-search]')).toBeVisible();
    await expect(page.locator('.library-empty-title')).toBeVisible();
  });

  test('latest find is shown immediately and all finds opens the real list', async ({ page }) => {
    await openLibrary(page);
    const postcard = page.locator('[data-find-postcard]');
    await expect(postcard).toBeVisible();
    await expect(postcard.getByRole('heading', { name: find.track })).toBeVisible();
    await expect(postcard).toContainText(find.stationName);
    await expect(postcard.getByRole('button', { name: /Все находки|All finds/ })).toBeVisible();
    await postcard.locator('.find-postcard-all').click();
    await expect(page.locator('[data-finds-list]')).toBeVisible();
  });

  test('first service choice remembers; service change only updates preference', async ({ page }) => {
    await openLibrary(page);
    const postcard = page.locator('[data-find-postcard]');
    await postcard.getByRole('button', { name: /Найти трек|Find track/ }).click();
    await page.locator('[data-track-service-option="spotify"]').click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('radio:finds:service:v1'))).toBe('spotify');
    await expect.poll(() => page.evaluate(() => (window as Window & { __openedUrls?: string[] }).__openedUrls?.length)).toBe(1);
    await expect.poll(() => page.evaluate(() => (window as Window & { __openedUrls?: string[] }).__openedUrls?.[0])).toContain('open.spotify.com/search/');
    await expect(postcard.getByRole('button', { name: /Найти в Spotify|Search Spotify/ })).toBeVisible();
    const opensBeforeChange = await page.evaluate(() => (window as Window & { __openedUrls?: string[] }).__openedUrls?.length);
    await postcard.getByRole('button', { name: /Сменить сервис|Change service/ }).click();
    await page.locator('[data-find-service-choice="youtube"]').click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('radio:finds:service:v1'))).toBe('youtube');
    expect(await page.evaluate(() => (window as Window & { __openedUrls?: string[] }).__openedUrls?.length)).toBe(opensBeforeChange);
    await expect(postcard.getByRole('button', { name: /Найти в YouTube/ })).toBeVisible();
    await postcard.getByRole('button', { name: /Найти в YouTube/ }).click();
    await expect.poll(() => page.evaluate(() => (window as Window & { __openedUrls?: string[] }).__openedUrls?.length)).toBe(2);
    await expect.poll(() => page.evaluate(() => (window as Window & { __openedUrls?: string[] }).__openedUrls?.[1])).toContain('youtube.com/results?search_query=');
  });

  test('closing the source sheet leaves the saved queue intact', async ({ page }) => {
    await openLibrary(page);
    const before = await queueSnapshot(page);
    await page.locator('[data-find-postcard]').getByRole('button', { name: /Об источнике:|About the source:/ }).click();
    await expect(page.locator('[data-calm-source]')).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-calm-source]')).toHaveCount(0);
    await expect(page.locator('[data-find-postcard] .find-postcard-listen')).toBeFocused();
    expect(await queueSnapshot(page)).toEqual(before);
  });

  test('long metadata and postcard remain within phone, tablet, and desktop viewports', async ({ page }) => {
    const longFind = { ...find, track: `A very long artist and track title ${'with an unusually extended name '.repeat(5)}` };
    for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 834, height: 1112 }, { width: 1440, height: 900 }]) {
      await openLibrary(page, [longFind], viewport);
      await expect(page.locator('[data-find-postcard]')).toBeVisible();
      const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowing, `horizontal overflow at ${viewport.width}px`).toBe(false);
    }
  });

  test('featured playlist title and actions fit beside a postcard at 990px', async ({ page }) => {
    const playlist = { id: 'postcard-playlist', name: 'Night cities', stationIds: stations.slice(0, 4).map((item) => item.stationuuid) };
    await openLibrary(page, [find], { width: 990, height: 790 }, [playlist]);
    const featured = page.locator('.library-preview-featured');
    await expect(featured.getByRole('heading', { name: playlist.name })).toBeVisible();
    await expect(featured.getByRole('button', { name: 'Слушать', exact: true })).toBeVisible();
    await expect(featured.getByRole('button', { name: 'Вперемешку', exact: true })).toBeVisible();
    const fits = await featured.evaluate((node) => {
      const title = node.querySelector('h2')!.getBoundingClientRect();
      const play = node.querySelector('.library-preview-actions button:first-child')!.getBoundingClientRect();
      const shuffle = node.querySelector('.library-preview-actions button:last-child')!.getBoundingClientRect();
      const bounds = node.getBoundingClientRect();
      return title.right <= bounds.right + 1 && play.right <= bounds.right + 1 && shuffle.right <= bounds.right + 1;
    });
    expect(fits).toBe(true);

  });

  test('empty finds link fits beside a playlist at 320px', async ({ page }) => {
    const playlist = { id: 'postcard-playlist', name: 'Night cities', stationIds: stations.slice(0, 4).map((item) => item.stationuuid) };
    await openLibrary(page, [], { width: 320, height: 740 }, [playlist]);
    const emptyFindLink = page.locator('.library-preview-find');
    await expect(emptyFindLink).toContainText('Открыть');
    const linkFits = await emptyFindLink.evaluate((node) => node.scrollWidth <= node.clientWidth);
    expect(linkFits).toBe(true);
  });
});
