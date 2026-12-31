import { describe, expect, it } from 'vitest';
import type { StationLite } from '../types';
import { calmGenreGroups } from './calmDiscoveries';
import { formatLocalizedStationTags } from './musicShowcaseFilter';
import { BROWSE_GENRE_CATALOG, normalizeSearchGenre, rankStationsForTags } from './stationGenre';
import { buildStories, storyStations } from '../screens/calmStories';
import { ruDictionary } from '../state/locales/ru';

const makeStation = (overrides: Partial<StationLite> & { stationuuid: string; name: string }): StationLite => ({
  url: 'https://stream.example.com/live',
  url_resolved: 'https://stream.example.com/live',
  homepage: '',
  favicon: '',
  country: 'Germany',
  state: '',
  tags: '',
  bitrate: 128,
  geo_lat: null,
  geo_long: null,
  lastcheckok: 1,
  ...overrides
});

describe('unified genre catalog and relevance ranking', () => {
  it('every curated browse genre has a Russian label and searchable aliases', () => {
    for (const entry of BROWSE_GENRE_CATALOG) {
      const label = (ruDictionary.genre as Record<string, string>)[entry.id];
      expect(label, `missing ru label for genre.${entry.id}`).toBeTruthy();
      expect(entry.aliases.length, `aliases for ${entry.id}`).toBeGreaterThan(0);
      const normLabel = normalizeSearchGenre(label);
      const matched = entry.aliases.some((alias) => {
        const normAlias = normalizeSearchGenre(alias);
        return normAlias === normLabel || normAlias.includes(normLabel) || normLabel.includes(normAlias);
      });
      expect(matched, `label "${label}" should be searchable via aliases for ${entry.id}`).toBe(true);
    }
  });

  it('ranks specialized stations ahead of one broad multi-genre broadcaster across 4 collections', () => {
    const pool: StationLite[] = [
      makeStation({
        stationuuid: 'broad-bbc6',
        name: 'BBC Radio 6 Music',
        country: 'United Kingdom',
        tags: 'alternative, blues, jazz, funk, world music, hip hop, rock'
      }),
      makeStation({
        stationuuid: 'spec-jazz',
        name: 'Rio Jazz Club',
        country: 'Brazil',
        tags: 'jazz, smooth jazz'
      }),
      makeStation({
        stationuuid: 'spec-funk',
        name: 'Paris Groove FM',
        country: 'France',
        tags: 'funk, soul, groove'
      }),
      makeStation({
        stationuuid: 'spec-world',
        name: 'Oaxaca Radio',
        country: 'Mexico',
        tags: 'world music, folk'
      }),
      makeStation({
        stationuuid: 'spec-hiphop',
        name: '2000 FM Hip-Hop',
        country: 'United States',
        tags: 'hip hop, rap'
      })
    ];

    const stories = buildStories(pool, [], 0);
    const seen = new Set<string>();
    const storyLeads: string[] = [];
    for (const story of stories) {
      const ranked = storyStations(story, pool, [], seen);
      if (ranked[0]) {
        seen.add(ranked[0].stationuuid);
        storyLeads.push(ranked[0].stationuuid);
      }
    }
    expect(new Set(storyLeads).size).toBe(storyLeads.length);
    expect(storyLeads).not.toContain('broad-bbc6');

    const groups = calmGenreGroups(pool);
    const findGroupLead = (id: string) => groups.find((g) => g.id === id)?.stations[0]?.stationuuid;
    const leads = [findGroupLead('jazz'), findGroupLead('soul'), findGroupLead('folk'), findGroupLead('hiphop')];
    expect(leads).toEqual(['spec-jazz', 'spec-funk', 'spec-world', 'spec-hiphop']);
  });

  it('never fabricates matches when the catalog is sparse', () => {
    const sparse = [
      makeStation({ stationuuid: 'only-rock', name: 'Only Rock', tags: 'rock, classic rock' })
    ];
    expect(rankStationsForTags(sparse, ['jazz', 'smooth jazz'])).toEqual([]);
  });

  it('prioritizes focusTags when formatting localized station tags', () => {
    const tags = formatLocalizedStationTags(
      'alternative, blues, smooth jazz',
      'ru',
      2,
      'Test FM',
      ['jazz', 'smooth jazz']
    );
    expect(tags[0]).toBe('Смуз-джаз');
  });
});
