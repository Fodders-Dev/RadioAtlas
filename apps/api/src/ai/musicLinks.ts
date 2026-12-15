// Deterministic, network-free external-music search links. Used for ANY music
// that is not a radio station (a specific track / album / artist — pop,
// underground, film & game OSTs). Each link points to the service's SEARCH
// page for the query, NEVER a guessed resource id, so it is structurally
// immune to hallucination.

import type { MusicService, ServiceLink } from './types.js';

const SERVICE_LABELS: Record<MusicService, string> = {
  yandex: 'Яндекс Музыка',
  zvuk: 'Звук',
  vk: 'VK Музыка',
  spotify: 'Spotify',
  soundcloud: 'SoundCloud',
  ytmusic: 'YouTube Music',
  youtube: 'YouTube'
};

// Each builder receives the ALREADY url-encoded query. Spotify takes the query
// in the path; the rest as a query-string parameter.
const SERVICE_URL_BUILDERS: Record<MusicService, (encoded: string) => string> = {
  yandex: (q) => `https://music.yandex.ru/search?text=${q}`,
  zvuk: (q) => `https://zvuk.com/search?query=${q}`,
  vk: (q) => `https://vk.com/audio?q=${q}`,
  spotify: (q) => `https://open.spotify.com/search/${q}`,
  soundcloud: (q) => `https://soundcloud.com/search?q=${q}`,
  ytmusic: (q) => `https://music.youtube.com/search?q=${q}`,
  youtube: (q) => `https://www.youtube.com/results?search_query=${q}`
};

export const ALL_MUSIC_SERVICES: MusicService[] = [
  'yandex',
  'zvuk',
  'vk',
  'spotify',
  'soundcloud',
  'ytmusic',
  'youtube'
];

export const isMusicService = (value: string): value is MusicService =>
  (ALL_MUSIC_SERVICES as string[]).includes(value);

// Parse the env list (AI_MUSIC_SERVICES) → ordered, de-duped, valid services.
// Empty / invalid → all seven.
export const parseMusicServices = (raw: string | undefined): MusicService[] => {
  const parsed = String(raw || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item): item is MusicService => isMusicService(item));
  const deduped = Array.from(new Set(parsed));
  return deduped.length ? deduped : [...ALL_MUSIC_SERVICES];
};

const stripPromoQueryTail = (raw: string): string => {
  let text = raw
    .replace(
      /\s*[(\[](?:(?:on|at|via|listen(?:\s+live)?\s+on)\s+)?(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:com|ru|net|org|fm|io|tv|online|radio|live|uk|de|fr|info|me|co)\b[^)\]]*[)\]]\s*$/i,
      ''
    )
    .trim();
  for (let pass = 0; pass < 2; pass += 1) {
    const match = /^(.*)\s+(?:[-–—|]|\/)\s+(.+)$/.exec(text);
    if (!match) break;
    const left = match[1]!.trim();
    const right = match[2]!.trim();
    if (!left || left.length < 2) break;
    const hasDomain =
      /\b(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:com|ru|net|org|fm|io|tv|online|radio|live|uk|de|fr|info|me|co)\b/i.test(
        right
      );
    const hasCta =
      /^(?:listen\s+(?:live|on|at)|live\s+on|tuning\s+in|broadcasting\s+from|on\s+air\s+at)\b/i.test(right);
    if (hasDomain || hasCta) {
      text = left;
      continue;
    }
    break;
  }
  return text.trim() || raw;
};

export const buildServiceSearchLinks = (
  query: string,
  services: MusicService[] = ALL_MUSIC_SERVICES
): ServiceLink[] => {
  const rawTrimmed = String(query || '').replace(/\s+/g, ' ').trim();
  if (!rawTrimmed) return [];
  const trimmed = stripPromoQueryTail(rawTrimmed);
  const encoded = encodeURIComponent(trimmed);
  return services.map((service) => ({
    service,
    label: SERVICE_LABELS[service],
    url: SERVICE_URL_BUILDERS[service](encoded),
    query: trimmed
  }));
};
