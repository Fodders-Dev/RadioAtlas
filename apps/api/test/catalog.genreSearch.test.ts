import assert from 'node:assert/strict';
import test from 'node:test';
import { attachSearchIndex, buildSearchResponse, type CatalogStation } from '../src/catalog/service.js';

const base = (overrides: Partial<CatalogStation>): CatalogStation => {
  const id = overrides.stationuuid || 'st-0';
  return {
    stationuuid: id,
    name: 'Station',
    url: `https://stream.example.com/${id}`,
    url_resolved: `https://stream.example.com/${id}`,
    homepage: '',
    favicon: '',
    tags: '',
    country: 'Germany',
    countrycode: 'DE',
    state: '',
    language: 'english',
    codec: 'MP3',
    bitrate: 128,
    geo_lat: null,
    geo_long: null,
    lastcheckok: 1,
    votes: 10,
    clickcount: 100,
    clicktrend: 2,
    ...overrides
  };
};

const fixture = attachSearchIndex([
  base({
    stationuuid: 'bbc6',
    name: 'BBC Radio 6 Music',
    country: 'United Kingdom',
    tags: 'alternative, blues, jazz, funk, world music, hip hop, rock',
    votes: 90000,
    clickcount: 500000,
    bitrate: 320
  }),
  base({
    stationuuid: 'dnb-1',
    name: 'DnBRadio.com',
    country: 'Germany',
    tags: 'drum and bass, jungle',
    language: 'english'
  }),
  base({
    stationuuid: 'dnb-2',
    name: 'Bassdrive',
    country: 'United States',
    tags: 'dnb, liquid',
    language: 'english'
  }),
  base({
    stationuuid: 'dnb-name',
    name: 'Драм-н-бейс Клуб',
    country: 'Russia',
    tags: 'electronic',
    language: 'russian'
  }),
  base({
    stationuuid: 'jazz-1',
    name: 'Tokyo Jazz Room',
    country: 'Japan',
    tags: 'jazz, smooth jazz',
    votes: 500
  }),
  base({
    stationuuid: 'funk-1',
    name: 'Groove Basement',
    country: 'France',
    tags: 'funk, soul, groove',
    votes: 450
  }),
  base({
    stationuuid: 'world-1',
    name: 'Oaxaca Tradicional',
    country: 'Mexico',
    tags: 'world music, folk',
    votes: 400
  }),
  base({
    stationuuid: 'hiphop-1',
    name: '2000 FM Hip-Hop',
    country: 'United States',
    tags: 'hip hop, rap',
    votes: 420
  }),
  base({
    stationuuid: 'metal-1',
    name: 'Iron Forge Radio',
    country: 'Finland',
    tags: 'heavy metal, metal',
    votes: 300
  }),
  base({
    stationuuid: 'bossa-1',
    name: 'Rio Bossa Nova',
    country: 'Brazil',
    tags: 'bossa nova, brazilian',
    votes: 280
  }),
  base({
    stationuuid: 'seoul-trap',
    name: 'Seoul Talk Radio',
    country: 'South Korea',
    tags: 'seoul, news, talk',
    votes: 800
  })
]);

const search = (overrides: Partial<Parameters<typeof buildSearchResponse>[1]>) =>
  buildSearchResponse(fixture, {
    q: '',
    country: '',
    language: '',
    tag: '',
    continent: '',
    limit: 20,
    cursor: 0,
    seed: 1,
    ...overrides
  });

test('Russian genre queries resolve English Radio Browser tags', () => {
  const byRu = search({ q: 'драм-н-бейс' });
  const byAltRu = search({ q: 'драм-н-бэйс' });
  const byEn = search({ q: 'dnb' });

  for (const res of [byRu, byAltRu, byEn]) {
    const ids = res.items.map((s) => s.stationuuid);
    assert.ok(ids.includes('dnb-1'), 'includes drum and bass station');
    assert.ok(ids.includes('dnb-2'), 'includes dnb station');
  }
  // Exact station-name match ranks above alias-only expansion
  assert.equal(byRu.items[0]?.stationuuid, 'dnb-name');

  assert.ok(search({ q: 'хип-хоп' }).items.some((s) => s.stationuuid === 'hiphop-1'));
  assert.ok(search({ q: 'метал' }).items.some((s) => s.stationuuid === 'metal-1'));
  assert.ok(search({ q: 'босса-нова' }).items.some((s) => s.stationuuid === 'bossa-1'));
});

test('genre alias search does not confuse Seoul with soul', () => {
  const soul = search({ q: 'соул', tag: '' });
  const ids = soul.items.map((s) => s.stationuuid);
  assert.ok(ids.includes('funk-1'));
  assert.ok(!ids.includes('seoul-trap'));
});

test('country, language and cursor pagination work with Russian genre aliases', () => {
  const de = search({ q: 'драм-н-бейс', country: 'Germany' });
  assert.deepEqual(de.items.map((s) => s.stationuuid), ['dnb-1']);

  const page1 = search({ q: 'драм-н-бейс', limit: 1, cursor: 0 });
  const page2 = search({ q: 'драм-н-бейс', limit: 1, cursor: Number(page1.nextCursor) });
  assert.equal(page1.items.length, 1);
  assert.equal(page2.items.length, 1);
  assert.notEqual(page1.items[0]?.stationuuid, page2.items[0]?.stationuuid);
});

test('four collections with one high-vote multi-genre station lead with four distinct specialized picks', () => {
  const jazz = search({ tagAliases: ['jazz', 'smooth jazz', 'acid jazz', 'swing', 'bebop'], collectionRank: true });
  const groove = search({ tagAliases: ['funk', 'soul', 'groove', 'disco'], collectionRank: true });
  const world = search({ tagAliases: ['world', 'world music', 'traditional', 'folk'], collectionRank: true });
  const hiphop = search({ tagAliases: ['hip hop', 'hip-hop', 'hiphop', 'rap'], collectionRank: true });

  const leads = [
    jazz.items[0]?.stationuuid,
    groove.items[0]?.stationuuid,
    world.items[0]?.stationuuid,
    hiphop.items[0]?.stationuuid
  ];

  assert.deepEqual(leads, ['jazz-1', 'funk-1', 'world-1', 'hiphop-1']);
  assert.equal(new Set(leads).size, 4);
  // Broad BBC Radio 6 Music is still reachable further down, never forced to #1
  assert.ok(jazz.items.some((s) => s.stationuuid === 'bbc6'));
});
