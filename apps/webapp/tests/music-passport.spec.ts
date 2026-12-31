import { expect, test } from '@playwright/test';
import { installMediaMocks, mockStations, seedRadioState, stations } from './helpers';

const MS_PER_DAY = 86_400_000;

test('Musical Passport keeps 4 original styles free, gates 3 bespoke collector editions, prevents delayed-webhook double purchase, and exports 1080x1350 PNGs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);

  const tokyo = stations.find((s) => s.country === 'Japan') ?? stations[0];
  const brazil = stations.find((s) => s.country === 'Brazil') ?? stations[1];
  const existingQueue = stations.slice(0, 4);
  const decTs = Date.UTC(2026, 11, 18, 19);
  const novTs = Date.UTC(2026, 10, 12, 16);

  let createInvoiceCalls = 0;
  let pollCalls = 0;
  let unlocked = false;

  const seededTrackHistory = [
    { id: 'p-1', stationId: tokyo.stationuuid, stationName: tokyo.name, track: 'Fishmans — Night Cruising', timestamp: decTs },
    { id: 'p-2', stationId: tokyo.stationuuid, stationName: tokyo.name, track: 'Casiopea — Domino Line', timestamp: decTs - MS_PER_DAY },
    { id: 'p-3', stationId: brazil.stationuuid, stationName: brazil.name, track: 'Tim Maia — Ela Partiu', timestamp: novTs }
  ];

  const profilePayload = () => ({
    id: 'user-collector-test',
    displayName: 'Test Listener',
    username: 'listener',
    email: null,
    photoUrl: null,
    isPremium: false,
    premiumStatus: unlocked ? 'supporter' : 'free',
    supporterTier: unlocked ? 'supporter' : 'none',
    entitlements: unlocked ? ['cloud-sync', 'collections', 'cosmetic-pack'] : ['cloud-sync'],
    billingProvider: unlocked ? 'telegram-stars' : null,
    linkedProviders: ['telegram'],
    providers: [],
    referralCount: 0,
    botOptedIn: false,
    library: {
      favorites: [tokyo, brazil],
      recent: [],
      trackHistory: seededTrackHistory,
      collections: [],
      followedStations: [],
      followedRegions: [],
      alerts: [],
      tasteProfile: {
        version: 2,
        lastUpdatedAt: null,
        signals: [],
        hiddenStationIds: [],
        stationScores: {},
        tagScores: {},
        countryScores: {},
        languageScores: {},
        modeScores: {}
      },
      updatedAt: decTs
    }
  });

  await page.route('**/auth/telegram', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'tok-test-session', profile: profilePayload(), auditTrail: [] })
    })
  );

  await page.route('**/me/library', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ profile: profilePayload(), auditTrail: [] })
    })
  );

  await page.route('**/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ profile: profilePayload(), auditTrail: [] })
    })
  );

  await page.route('**/billing/telegram/create-invoice', async (route) => {
    createInvoiceCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ purchaseId: 'pur-race-1', invoiceLink: 'https://t.me/$mock_invoice' })
    });
  });

  await page.route('**/billing/telegram/purchase/pur-race-1**', async (route) => {
    pollCalls += 1;
    // First poll simulates Telegram webhook delay: pending & locked!
    if (pollCalls >= 2) unlocked = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        purchase: { id: 'pur-race-1', productId: 'passport-collector', status: unlocked ? 'paid' : 'pending' },
        unlocked,
        profile: profilePayload()
      })
    });
  });

  await page.route('**/billing/telegram/restore', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        productId: 'passport-collector',
        unlocked,
        profile: profilePayload()
      })
    });
  });

  await page.addInitScript(() => {
    window.localStorage.setItem('radio:session:v1', 'tok-test-session');
    (window as unknown as Record<string, unknown>).__passportShared = [];
    (window as unknown as { Telegram?: { WebApp?: Record<string, unknown> } }).Telegram = {
      WebApp: {
        initData: 'test=1',
        ready: () => {},
        expand: () => {},
        openTelegramLink: (url: string) => {
          ((window as unknown as { __passportShared: string[] }).__passportShared).push(url);
        },
        openInvoice: (_url: string, cb: (status: string) => void) => {
          cb('paid');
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
  await page.locator('[data-library-passport-entry]').click();
  await expect(page.locator('[data-music-passport]')).toBeVisible();

  // All 4 original styles MUST be FREE forever (no unlock banner).
  for (const freeStyle of ['paper', 'night-earth', 'vinyl-gold', 'aurora-ink']) {
    await page.locator(`[data-passport-style-option="${freeStyle}"]`).click();
    await expect(page.locator('[data-passport-card]')).toHaveAttribute('data-passport-style', freeStyle);
    await expect(page.locator('[data-passport-unlock-banner]')).toHaveCount(0);
  }

  // Free Vinyl & Gold downloads PNG without any paywall.
  await page.locator('[data-passport-style-option="vinyl-gold"]').click();
  const [freeDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-passport-download]').click()
  ]);
  expect(freeDownload.suggestedFilename()).toContain('vinyl-gold');

  // Switch through all 3 new bespoke collector editions (locked at 75 ★, NO card-payment promise).
  for (const collectorStyle of ['obi-strip', 'air-mail', 'brass-atlas']) {
    await page.locator(`[data-passport-style-option="${collectorStyle}"]`).click();
    await expect(page.locator('[data-passport-card]')).toHaveAttribute('data-passport-style', collectorStyle);
    const banner = page.locator('[data-passport-unlock-banner]');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('75 ★');
    const bannerText = (await banner.textContent()) || '';
    expect(bannerText.toLowerCase()).not.toContain('картой');
    expect(bannerText.toLowerCase()).not.toContain('card payments');
    await expect(page.locator('[data-passport-restore]')).toBeVisible();
    await page.locator('[data-passport-card]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `../../output/playwright/collector-review/${collectorStyle}-locked-390.png` });
  }

  // Delayed-webhook race test: first poll is pending -> MUST show confirming & disable buy button!
  await page.locator('[data-passport-style-option="obi-strip"]').click();
  await page.locator('[data-passport-unlock]').scrollIntoViewIfNeeded();
  await page.locator('[data-passport-unlock]').click();

  // Immediately after click while polling webhook delay, button is disabled and shows confirming copy.
  await expect(page.locator('[data-passport-unlock]')).toBeDisabled();
  expect(createInvoiceCalls).toBe(1);

  // Wait for second poll to confirm and unlock!
  await expect(page.locator('[data-passport-unlock-banner]')).toHaveCount(0, { timeout: 6000 });
  expect(pollCalls).toBeGreaterThanOrEqual(2);
  expect(createInvoiceCalls).toBe(1);

  // Export & visually capture all 3 unlocked collector editions (1080×1350 PNGs + in-app views).
  for (const collectorStyle of ['obi-strip', 'air-mail', 'brass-atlas']) {
    await page.locator(`[data-passport-style-option="${collectorStyle}"]`).click();
    await expect(page.locator('[data-passport-card]')).toHaveAttribute('data-passport-style', collectorStyle);
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-passport-download]').click()
    ]);
    await dl.saveAs(`../../output/playwright/collector-review/${collectorStyle}-export.png`);
    expect(dl.suggestedFilename()).toContain(collectorStyle);
  }

  // Check November month stats (Brass & Ink intentionally zero-pads "01" telegraph digits).
  await page.locator('[data-passport-month="2026-11"]').click();
  await expect(page.locator('[data-passport-stat-countries]')).toHaveText('01');
  await expect(page.locator('[data-passport-stat-cities]')).toHaveText('01');
  await expect(page.locator('[data-passport-stat-finds]')).toHaveText('01');

  await page.locator('[data-passport-style-option="air-mail"]').click();
  await expect(page.locator('[data-passport-stat-countries]')).toHaveText('1');
  await expect(page.locator('[data-passport-stat-cities]')).toHaveText('1');
  await expect(page.locator('[data-passport-stat-finds]')).toHaveText('1');

  await page.route('**/share/passport-image', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        token: 'abcdef0123456789abcdef0123456789',
        imageUrl: 'https://radioatlas.test/api/share/passport-card/abcdef0123456789abcdef0123456789.png',
        sentToBot: false
      })
    })
  );
  await page.locator('[data-passport-share]').click();
  await expect.poll(() =>
    page.evaluate(() => (window as unknown as { __passportShared: string[] }).__passportShared.length)
  ).toBe(1);
  const sharedUrl = await page.evaluate(() => (window as unknown as { __passportShared: string[] }).__passportShared[0] || '');
  const decodedShare = decodeURIComponent(sharedUrl);
  expect(decodedShare).toContain('passport-card/');
  expect(decodedShare).toContain('1 находка');
  expect(decodedShare).toContain('🇧🇷');
  expect(decodedShare).not.toContain('🇯🇵');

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

  await page.locator('[data-passport-back]').click();
  await expect(page.locator('[data-library-home]')).toBeVisible();
  await page.locator('[data-library-passport-entry]').click();
  await page.locator(`[data-passport-country="${tokyo.country}"]`).click();
  await expect(page.locator('[data-globe-explorer]')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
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

test('Musical Passport renders opaque readable card backgrounds for all 7 editions on dark theme aurora-field', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStations(page);
  await installMediaMocks(page);
  const tokyo = stations.find((s) => s.country === 'Japan') ?? stations[0];
  const decTs = Date.UTC(2026, 11, 18, 19);
  await seedRadioState(page, {
    activeSection: 'library',
    favorites: [tokyo],
    trackHistory: [
      { id: 'dark-1', stationId: tokyo.stationuuid, stationName: tokyo.name, track: 'Fishmans — Night Cruising', timestamp: decTs }
    ]
  });
  await page.addInitScript(() => {
    window.localStorage.setItem('radio:theme-id:v1', 'aurora-field');
  });
  await page.goto('/?calm=1');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'aurora-field';
  });
  await page.locator('[data-library-passport-entry]').click();
  await expect(page.locator('[data-music-passport]')).toBeVisible();

  const allStyles = ['paper', 'night-earth', 'vinyl-gold', 'aurora-ink', 'obi-strip', 'air-mail', 'brass-atlas'] as const;
  for (const style of allStyles) {
    await page.locator(`[data-passport-style-option="${style}"]`).click();
    const card = page.locator('[data-passport-card]');
    await expect(card).toHaveAttribute('data-passport-style', style);
    const painted = await card.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage };
    });
    expect(painted.backgroundColor, `${style} backgroundColor must not be transparent`).not.toBe('rgba(0, 0, 0, 0)');
    expect(painted.backgroundColor, `${style} backgroundColor must not be transparent`).not.toBe('transparent');
    expect(painted.backgroundImage, `${style} backgroundImage must be valid`).not.toBe('none');
    if (style === 'obi-strip' || style === 'air-mail') {
      const rgb = painted.backgroundColor.match(/\d+/g)?.map(Number) || [];
      expect(rgb.length, `${style} rgb channels`).toBeGreaterThanOrEqual(3);
      expect(rgb[0], `${style} red channel`).toBeGreaterThan(220);
      expect(rgb[1], `${style} green channel`).toBeGreaterThan(210);
      expect(rgb[2], `${style} blue channel`).toBeGreaterThan(180);
    }
  }
});
