import { describe, expect, it } from 'vitest';
import { resolveCalmMiniCopy } from './calmMiniSubtitle';

const LABELS = {
  error: 'Станция молчит',
  buffering: 'Подключаем поток...',
  paused: 'На паузе',
  onAir: 'Сейчас в эфире'
};

describe('resolveCalmMiniCopy', () => {
  it('avoids repeating the station name twice when playing without live track metadata', () => {
    expect(
      resolveCalmMiniCopy({
        stationName: 'Dance Wave!',
        track: '',
        playerStatus: 'playing',
        isPlaying: true,
        country: 'Венгрия',
        genre: 'Электроника',
        labels: LABELS
      })
    ).toEqual({
      title: 'Dance Wave!',
      subtitle: 'Венгрия · Электроника'
    });
  });

  it('falls back to on-air label when playing without track, country, or genre', () => {
    expect(
      resolveCalmMiniCopy({
        stationName: 'Mystery FM',
        track: null,
        playerStatus: 'playing',
        isPlaying: true,
        country: '',
        genre: '',
        labels: LABELS
      })
    ).toEqual({
      title: 'Mystery FM',
      subtitle: 'Сейчас в эфире'
    });
  });

  it('displays live track in title and station name in subtitle when track is known', () => {
    expect(
      resolveCalmMiniCopy({
        stationName: 'Dance Wave!',
        track: 'Daft Punk — One More Time',
        playerStatus: 'playing',
        isPlaying: true,
        country: 'Венгрия',
        genre: 'Электроника',
        labels: LABELS
      })
    ).toEqual({
      title: 'Daft Punk — One More Time',
      subtitle: 'Dance Wave!'
    });
  });

  it('preserves buffering, error, and paused status labels', () => {
    expect(
      resolveCalmMiniCopy({
        stationName: 'SomaFM',
        track: '',
        playerStatus: 'buffering',
        isPlaying: false,
        labels: LABELS
      }).subtitle
    ).toBe('Подключаем поток...');

    expect(
      resolveCalmMiniCopy({
        stationName: 'SomaFM',
        track: '',
        playerStatus: 'error',
        isPlaying: false,
        labels: LABELS
      }).subtitle
    ).toBe('Станция молчит');

    expect(
      resolveCalmMiniCopy({
        stationName: 'SomaFM',
        track: '',
        playerStatus: 'paused',
        isPlaying: false,
        labels: LABELS
      }).subtitle
    ).toBe('На паузе');
  });
});
