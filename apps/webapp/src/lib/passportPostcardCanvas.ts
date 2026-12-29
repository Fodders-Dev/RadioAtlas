import type { MusicPassportSummary, PassportMonthRecap, PassportStyleId } from './musicPassport';

type ThemeTokens = {
  bgTop: string;
  bgBottom: string;
  glow: string;
  ink: string;
  muted: string;
  accent: string;
  line: string;
  chipBg: string;
  sealBg: string;
};

const STYLE_TOKENS: Record<PassportStyleId, ThemeTokens> = {
  paper: {
    bgTop: '#f8f0df',
    bgBottom: '#ecdfc6',
    glow: 'rgba(181, 86, 56, 0.16)',
    ink: '#2d261f',
    muted: '#665848',
    accent: '#a94730',
    line: 'rgba(92, 74, 54, 0.22)',
    chipBg: 'rgba(255, 250, 238, 0.85)',
    sealBg: '#a94730'
  },
  'night-earth': {
    bgTop: '#0d1a33',
    bgBottom: '#162847',
    glow: 'rgba(244, 180, 92, 0.22)',
    ink: '#fff2d8',
    muted: '#b5c4de',
    accent: '#f0b65e',
    line: 'rgba(255, 232, 189, 0.22)',
    chipBg: 'rgba(255, 255, 255, 0.09)',
    sealBg: '#f0b65e'
  },
  'vinyl-gold': {
    bgTop: '#241c17',
    bgBottom: '#3c2b1f',
    glow: 'rgba(232, 190, 108, 0.26)',
    ink: '#fdf0d4',
    muted: '#d8c2a0',
    accent: '#e2b562',
    line: 'rgba(226, 181, 98, 0.30)',
    chipBg: 'rgba(255, 240, 204, 0.10)',
    sealBg: '#d8a64d'
  },
  'aurora-ink': {
    bgTop: '#10272a',
    bgBottom: '#1b3a40',
    glow: 'rgba(126, 214, 193, 0.22)',
    ink: '#eefaf6',
    muted: '#a9cec6',
    accent: '#83d9c3',
    line: 'rgba(131, 217, 195, 0.26)',
    chipBg: 'rgba(255, 255, 255, 0.09)',
    sealBg: '#83d9c3'
  }
};

export type PassportCanvasLabels = {
  brand: string;
  title: string;
  countries: string;
  cities: string;
  finds: string;
  topStation: string;
  signatureTrack: string;
  footer: string;
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const wrapText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
};

export const renderPassportPostcardPng = async (
  passport: MusicPassportSummary,
  options: {
    style: PassportStyleId;
    month: PassportMonthRecap | null;
    labels: PassportCanvasLabels;
  }
): Promise<Blob | null> => {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const t = STYLE_TOKENS[options.style] ?? STYLE_TOKENS.paper;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t.bgTop);
  grad.addColorStop(1, t.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Atmospheric glow & subtle signal rings
  const rad = ctx.createRadialGradient(W * 0.82, H * 0.16, 40, W * 0.82, H * 0.16, 620);
  rad.addColorStop(0, t.glow);
  rad.addColorStop(1, 'transparent');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  for (const r of [140, 220, 310, 410]) {
    ctx.beginPath();
    ctx.arc(W - 140, 210, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Inner passport border
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 40);
  ctx.stroke();

  // Header brand + optional month pill
  ctx.fillStyle = t.accent;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.brand.toUpperCase(), 96, 134);

  if (options.month) {
    ctx.fillStyle = t.muted;
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(options.month.label.toUpperCase(), 96, 176);
  }

  // Title
  ctx.fillStyle = t.ink;
  ctx.font = 'italic 600 78px Georgia, "Times New Roman", serif';
  ctx.fillText(options.labels.title, 96, 290);

  // Divider
  ctx.strokeStyle = t.line;
  ctx.beginPath();
  ctx.moveTo(96, 340);
  ctx.lineTo(W - 96, 340);
  ctx.stroke();

  // Key stats row
  const stats = [
    { value: String(options.month ? options.month.countryCount : passport.countries.length), label: options.labels.countries },
    { value: String(passport.uniqueCityCount), label: options.labels.cities },
    { value: String(options.month ? options.month.findCount : passport.totalFinds), label: options.labels.finds }
  ];
  const colW = (W - 192) / 3;
  stats.forEach((stat, idx) => {
    const x = 96 + idx * colW;
    ctx.fillStyle = t.ink;
    ctx.font = '700 84px Georgia, "Times New Roman", serif';
    ctx.fillText(stat.value, x, 466);
    ctx.fillStyle = t.muted;
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(stat.label.toUpperCase(), x, 508);
  });

  // Country stamp pills
  let chipX = 96;
  let chipY = 582;
  const maxChipX = W - 96;
  const countryLabels = (options.month ? options.month.countries : passport.countries.map((c) => `${c.flagEmoji ? `${c.flagEmoji} ` : ''}${c.countryLabel}`)).slice(0, 8);
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  for (const label of countryLabels) {
    const w = ctx.measureText(label).width + 44;
    if (chipX + w > maxChipX && chipX > 96) {
      chipX = 96;
      chipY += 68;
    }
    ctx.fillStyle = t.chipBg;
    drawRoundedRect(ctx, chipX, chipY, Math.min(w, W - 192), 54, 27);
    ctx.fill();
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = t.ink;
    ctx.fillText(label, chipX + 22, chipY + 36);
    chipX += w + 16;
  }

  // Top station & signature track panel
  const cardTop = Math.max(760, chipY + 116);
  ctx.fillStyle = t.chipBg;
  drawRoundedRect(ctx, 96, cardTop, W - 192, 340, 32);
  ctx.fill();
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const topStation = options.month?.topStationName || passport.topStations[0]?.stationName || '—';
  const topTrack = options.month?.topTrack || passport.topStations[0]?.latestTrack || '—';

  ctx.fillStyle = t.accent;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.topStation.toUpperCase(), 140, cardTop + 66);

  ctx.fillStyle = t.ink;
  ctx.font = '700 44px system-ui, -apple-system, sans-serif';
  const stationLines = wrapText(ctx, topStation, W - 280, 1);
  ctx.fillText(stationLines[0] ?? '—', 140, cardTop + 124);

  ctx.fillStyle = t.accent;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.signatureTrack.toUpperCase(), 140, cardTop + 204);

  ctx.fillStyle = t.ink;
  ctx.font = 'italic 600 40px Georgia, "Times New Roman", serif';
  const trackLines = wrapText(ctx, topTrack, W - 280, 2);
  trackLines.forEach((line, i) => {
    ctx.fillText(line, 140, cardTop + 258 + i * 48);
  });

  // Footer
  ctx.fillStyle = t.muted;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.footer, 96, H - 96);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
};
