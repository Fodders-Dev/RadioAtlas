import type { StationLite } from '../types';
import { rankStationsForTags } from './stationGenre';

// Editorial entry points describe catalogue genres, never the current track.
// Each direction uses one explicit tags array for BOTH local preview matching
// and paged API continuation so the promise never drifts after «Ещё».
const directions = [
  { id: 'pixels', query: 'chiptune', tags: ['chiptune', '8-bit', '8 bit', 'game music', 'video game music'] },
  { id: 'jazz', query: 'jazz', tags: ['jazz', 'acid jazz', 'smooth jazz', 'bebop', 'swing'] },
  { id: 'ambient', query: 'ambient', tags: ['ambient', 'downtempo', 'chillout'] },
  { id: 'electronic', query: 'electronic', tags: ['electronic', 'electronica', 'techno', 'house', 'dance'] },
  { id: 'folk', query: 'folk', tags: ['folk', 'world', 'world music', 'traditional'] },
  { id: 'classical', query: 'classical', tags: ['classical', 'baroque', 'opera'] },
  { id: 'pop', query: 'pop', tags: ['pop', 'jpop', 'kpop', 'k-pop', 'j-pop'] },
  { id: 'rock', query: 'rock', tags: ['rock', 'classic rock', 'alternative', 'indie', 'punk', 'pop rock'] },
  { id: 'hiphop', query: 'hip hop', tags: ['hip hop', 'hip-hop', 'hiphop', 'rap', 'rnb', 'r&b'] },
  { id: 'soul', query: 'soul', tags: ['soul', 'funk', 'disco', 'groove'] },
  { id: 'metal', query: 'metal', tags: ['metal', 'heavy metal', 'death metal', 'black metal'] },
  { id: 'reggae', query: 'reggae', tags: ['reggae', 'dub', 'ska', 'dancehall'] },
  { id: 'latin', query: 'latin', tags: ['latin', 'salsa', 'samba', 'bossa nova', 'reggaeton'] },
  { id: 'blues', query: 'blues', tags: ['blues', 'rhythm and blues'] },
  { id: 'synthwave', query: 'synthwave', tags: ['synthwave', 'retrowave', 'synthpop'] }
];

export function calmDiscoveries(stations: StationLite[]) {
  const used = new Set<string>();
  return directions.flatMap((direction) => {
    const ranked = rankStationsForTags(stations, direction.tags, { excludeIds: used, exactOnly: true });
    const station = ranked.find((s) => !used.has(s.stationuuid));
    if (!station) return [];
    used.add(station.stationuuid);
    return [{ id: direction.id, query: direction.query, tags: direction.tags, station }];
  }).slice(0, 4);
}

export function calmGenreGroups(stations: StationLite[]) {
  const usedLeads = new Set<string>();
  return directions.map((direction) => {
    const ranked = rankStationsForTags(stations, direction.tags, { excludeIds: usedLeads, exactOnly: true });
    if (ranked[0]) usedLeads.add(ranked[0].stationuuid);
    return {
      id: direction.id,
      query: direction.query,
      tags: direction.tags,
      stations: ranked
    };
  }).filter((group) => group.stations.length > 0);
}
