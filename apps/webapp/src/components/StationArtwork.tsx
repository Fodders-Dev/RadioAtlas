import { useMemo, useState, type CSSProperties } from 'react';
import { getProxiedAssetUrl } from '../lib/assetUrl';
import { hashArtworkSeed } from '../lib/artwork';
import type { StationLite } from '../types';
import './StationArtwork.css';

type StationArtworkProps = {
  station: StationLite | null;
  size?: 'sm' | 'md' | 'card' | 'dock';
  className?: string;
  priority?: boolean;
};

const BROKEN_ARTWORK_URLS = new Set<string>();
const LOADED_ARTWORK_URLS = new Set<string>();

const editorialPalettes = [
  { paper: '#1b1d20', ink: '#f5f2eb', motif: '#f5f2eb' }, // obsidian
  { paper: '#b4331d', ink: '#fff5ef', motif: '#fff5ef' }, // vermilion
  { paper: '#213746', ink: '#f0f4f7', motif: '#f0f4f7' }, // slate blue
  { paper: '#284032', ink: '#eff5f0', motif: '#eff5f0' }, // forest pine
  { paper: '#4c3726', ink: '#f6efe6', motif: '#f6efe6' } // espresso
] as const;

const toMonogram = (value?: string) => {
  const cleaned = (value || '').trim();
  if (!cleaned) return '?';
  const words = cleaned
    .split(/[\s\-_/·.]+/)
    .map((word) => Array.from(word).filter((char) => /\p{L}|\p{N}/u.test(char)).join(''))
    .filter(Boolean);
  if (words.length >= 2) {
    return `${Array.from(words[0])[0]}${Array.from(words[1])[0]}`.toUpperCase();
  }
  const compact = words[0] || cleaned;
  return Array.from(compact).slice(0, 2).join('').toUpperCase() || '?';
};

export const StationArtwork = ({
  station,
  size = 'md',
  className = '',
  priority = false
}: StationArtworkProps) => {
  const [, rerenderBrokenSource] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState('');
  const artworkCandidates = [
    { kind: 'station-artwork', url: getProxiedAssetUrl(station?.stationArtwork?.trim()) },
    { kind: 'favicon', url: getProxiedAssetUrl(station?.favicon?.trim()) }
  ].filter(
    (candidate, index, candidates) =>
      Boolean(candidate.url) &&
      candidates.findIndex((item) => item.url === candidate.url) === index
  );
  const selectedArtwork = artworkCandidates.find(
    (candidate) => !BROKEN_ARTWORK_URLS.has(candidate.url)
  );
  const imageSrc = selectedArtwork?.url || '';
  const showImage = Boolean(imageSrc);
  const imageLoaded = showImage && (loadedSrc === imageSrc || LOADED_ARTWORK_URLS.has(imageSrc));
  const artworkSource = selectedArtwork?.kind || 'generated';
  const initial = toMonogram(station?.name);
  const palette = useMemo(() => {
    const seed =
      station?.stationuuid?.trim() ||
      [station?.name, station?.country].filter(Boolean).join(':') ||
      'radio';
    const hash = hashArtworkSeed(seed);
    return {
      ...editorialPalettes[hash % editorialPalettes.length],
      pattern: `editorial-${(hash >>> 8) % 3}`
    };
  }, [station?.country, station?.name, station?.stationuuid]);

  const handleImageLoad = () => {
    if (imageSrc) {
      LOADED_ARTWORK_URLS.add(imageSrc);
      setLoadedSrc(imageSrc);
    }
  };

  const handleImageError = () => {
    if (imageSrc) {
      BROKEN_ARTWORK_URLS.add(imageSrc);
      LOADED_ARTWORK_URLS.delete(imageSrc);
    }
    rerenderBrokenSource((version) => version + 1);
  };

  const style = {
    '--station-artwork-paper': palette.paper,
    '--station-artwork-ink': palette.ink,
    '--station-artwork-motif': palette.motif
  } as CSSProperties;

  return (
    <div
      className={`station-artwork station-artwork-editorial station-artwork-${size} ${className}`.trim()}
      data-has-image={showImage ? 'true' : 'false'}
      data-image-loaded={imageLoaded ? 'true' : 'false'}
      data-artwork-source={artworkSource}
      data-artwork-pattern={palette.pattern}
      style={style}
      aria-hidden="true"
    >
      {!imageLoaded ? <span>{initial}</span> : null}
      {showImage ? (
        <img
          key={imageSrc}
          ref={(img) => {
            if (img && img.complete && img.naturalWidth > 0 && !imageLoaded) {
              LOADED_ARTWORK_URLS.add(imageSrc);
              setLoadedSrc(imageSrc);
            }
          }}
          src={imageSrc || ''}
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          {...(priority ? { fetchpriority: 'high' } : {})}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={handleImageLoad}
          onError={handleImageError}
        />
      ) : null}
    </div>
  );
};
