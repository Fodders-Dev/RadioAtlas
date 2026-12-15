import { describe, expect, it } from 'vitest';
import {
  formatLocalizedStationTags,
  isMusicShowcaseStation,
  localizeContinentLabel,
  localizeTagLabel,
  matchesExactMusicalTag,
  scoreMusicShowcaseStation
} from './musicShowcaseFilter';

describe('musicShowcaseFilter', () => {
  it('keeps genuine music stations in the default showcase', () => {
    expect(
      isMusicShowcaseStation({
        name: 'FIP Autour du Jazz',
        tags: 'jazz,groove,paris',
        country: 'France'
      })
    ).toBe(true);

    expect(
      isMusicShowcaseStation({
        name: 'Tokyo FM',
        tags: 'pop,jpop',
        country: 'Japan'
      })
    ).toBe(true);
  });

  it('filters out religious sermons, pure talk/news stations, and gachi meme spoofs', () => {
    expect(
      isMusicShowcaseStation({
        name: 'Radio Espoir',
        tags: 'christian,gospel,sermon',
        country: 'Cote d Ivoire'
      })
    ).toBe(false);

    expect(
      isMusicShowcaseStation({
        name: 'France Info',
        tags: 'news,talk,information',
        country: 'France'
      })
    ).toBe(false);

    expect(
      isMusicShowcaseStation({
        name: 'Gachi Station #1',
        tags: 'gachi,jazz,right version',
        country: 'Antarctica'
      })
    ).toBe(false);

    expect(
      isMusicShowcaseStation({
        name: 'Ορθοδοξία Μυτηλιναίος',
        tags: '',
        country: 'Greece'
      })
    ).toBe(false);

    expect(
      isMusicShowcaseStation({
        name: 'Православное Радио Вера',
        tags: '',
        country: 'Russia'
      })
    ).toBe(false);
  });

  it('matches exact musical tags for CalmCrossroads without leaking memes or unrelated stations', () => {
    expect(
      matchesExactMusicalTag(
        { name: 'Blue Note Stream', tags: 'jazz,bebop', country: 'United States' },
        'jazz'
      )
    ).toBe(true);

    expect(
      matchesExactMusicalTag(
        { name: 'Gachi Station #1', tags: 'jazz,gachimuchi', country: 'Antarctica' },
        'jazz'
      )
    ).toBe(false);

    expect(
      matchesExactMusicalTag(
        { name: 'Berlin Pulse', tags: 'techno,house', country: 'Germany' },
        'jazz'
      )
    ).toBe(false);
  });

  it('localizes raw English tags and continents to clean Russian labels without duplicates', () => {
    expect(formatLocalizedStationTags('pop, pop music, radio, mp3, electronic', 'ru', 3)).toEqual([
      'Поп',
      'Электроника'
    ]);

    expect(formatLocalizedStationTags('jazz, smooth jazz, chillout', 'ru', 2)).toEqual([
      'Джаз',
      'Смуз-джаз'
    ]);

    expect(localizeTagLabel('ambient', 'ru')).toBe('Эмбиент');
    expect(localizeContinentLabel('Europe', 'ru')).toBe('Европа');
    expect(localizeContinentLabel('North America', 'ru')).toBe('Северная Америка');
    expect(formatLocalizedStationTags('Various, electronic', 'ru', 2)).toEqual(['Электроника']);
    expect(formatLocalizedStationTags('Various', 'ru', 2)).toEqual([]);
  });

  it('splits +-joined tags, space-separated tag dumps, and removes self-referential brand echoes', () => {
    expect(formatLocalizedStationTags('Rock+pop, 128kbps', 'ru', 3, 'MDR SPUTNIK')).toEqual([
      'Рок',
      'Поп'
    ]);

    expect(
      formatLocalizedStationTags('club dance electronic house trance', 'ru', 3, 'Club Beats')
    ).toEqual(['Клубная', 'Танцевальная', 'Электроника']);

    expect(
      formatLocalizedStationTags('радио ваня, pop, retro', 'ru', 2, 'Радио Ваня')
    ).toEqual(['Поп', 'Ретро']);

    expect(
      formatLocalizedStationTags('ert, world music, jazz', 'ru', 2, 'ERT Kosmos')
    ).toEqual(['Мировая музыка', 'Джаз']);
  });

  it('scores rich HTTPS genre-tagged music stations higher than untagged HTTP streams for Golden Start', () => {
    const rich = scoreMusicShowcaseStation({
      name: 'FIP Jazz',
      tags: 'jazz,groove',
      country: 'France',
      url_resolved: 'https://icecast.radiofrance.fr/fipjazz-hifi.aac',
      favicon: 'https://www.radiofrance.fr/favicon.png',
      bitrate: 192
    });
    const bare = scoreMusicShowcaseStation({
      name: 'Máxn FM',
      tags: '',
      country: 'Greece',
      url_resolved: 'http://maxhfm.streams.gr:8000/live'
    });
    const sermon = scoreMusicShowcaseStation({
      name: 'Bible Sermon Radio',
      tags: 'christian,sermon',
      country: 'United States',
      url_resolved: 'https://sermon.example.com/live'
    });

    expect(rich).toBeGreaterThan(bare + 40);
    expect(sermon).toBeLessThan(0);
  });
});
