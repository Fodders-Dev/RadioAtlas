import type {
  MusicPassportSummary,
  PassportMonthRecap,
  PassportRoutePoint,
  PassportStyleId
} from './musicPassport';
import { drawWorldMapOnCanvas, loadWorldRings, type WorldRing } from './worldMapGeometry';

type ThemeTokens = {
  bgTop: string;
  bgBottom: string;
  glow: string;
  glowAlt: string;
  ink: string;
  muted: string;
  accent: string;
  line: string;
  land: string;
  chipBg: string;
  sealBg: string;
  stampInk: string;
};

const STYLE_TOKENS: Record<PassportStyleId, ThemeTokens> = {
  paper: {
    bgTop: '#f9f1e1',
    bgBottom: '#eadbc0',
    glow: 'rgba(169, 71, 48, 0.16)',
    glowAlt: 'rgba(34, 62, 92, 0.10)',
    ink: '#2d251d',
    muted: '#665746',
    accent: '#a94730',
    line: 'rgba(92, 74, 54, 0.24)',
    land: 'rgba(116, 94, 68, 0.14)',
    chipBg: 'rgba(255, 251, 242, 0.86)',
    sealBg: '#a94730',
    stampInk: '#8d3622'
  },
  'night-earth': {
    bgTop: '#0a162d',
    bgBottom: '#15294c',
    glow: 'rgba(244, 180, 92, 0.24)',
    glowAlt: 'rgba(84, 148, 224, 0.22)',
    ink: '#fff2d8',
    muted: '#b5c6e0',
    accent: '#f0b65e',
    line: 'rgba(255, 232, 189, 0.22)',
    land: 'rgba(112, 158, 212, 0.16)',
    chipBg: 'rgba(255, 255, 255, 0.08)',
    sealBg: '#f0b65e',
    stampInk: '#f4c77c'
  },
  'vinyl-gold': {
    bgTop: '#1f1813',
    bgBottom: '#39281c',
    glow: 'rgba(232, 190, 108, 0.28)',
    glowAlt: 'rgba(176, 128, 60, 0.14)',
    ink: '#fdf0d4',
    muted: '#d8c2a0',
    accent: '#e2b562',
    line: 'rgba(226, 181, 98, 0.30)',
    land: 'rgba(226, 181, 98, 0.13)',
    chipBg: 'rgba(255, 240, 204, 0.09)',
    sealBg: '#d8a64d',
    stampInk: '#f0ca7d'
  },
  'aurora-ink': {
    bgTop: '#0c2326',
    bgBottom: '#183a40',
    glow: 'rgba(126, 214, 193, 0.26)',
    glowAlt: 'rgba(124, 156, 236, 0.18)',
    ink: '#eefaf6',
    muted: '#a9cec6',
    accent: '#83d9c3',
    line: 'rgba(131, 217, 195, 0.26)',
    land: 'rgba(131, 217, 195, 0.14)',
    chipBg: 'rgba(255, 255, 255, 0.08)',
    sealBg: '#83d9c3',
    stampInk: '#a5ebda'
  },
  'obi-strip': {
    bgTop: '#f4ecd9',
    bgBottom: '#e7dac0',
    glow: 'rgba(198, 57, 40, 0.12)',
    glowAlt: 'rgba(27, 25, 24, 0.08)',
    ink: '#1b1918',
    muted: '#5a5248',
    accent: '#c63928',
    line: 'rgba(27, 25, 24, 0.22)',
    land: 'rgba(27, 25, 24, 0.13)',
    chipBg: 'rgba(255, 252, 244, 0.9)',
    sealBg: '#c63928',
    stampInk: '#c63928'
  },
  'air-mail': {
    bgTop: '#fcf7eb',
    bgBottom: '#efe5cf',
    glow: 'rgba(29, 59, 102, 0.08)',
    glowAlt: 'rgba(182, 54, 44, 0.08)',
    ink: '#1b283d',
    muted: '#566378',
    accent: '#b6362c',
    line: 'rgba(29, 59, 102, 0.24)',
    land: 'rgba(29, 59, 102, 0.14)',
    chipBg: 'rgba(255, 253, 248, 0.9)',
    sealBg: '#1d3b66',
    stampInk: '#b6362c'
  },
  'brass-atlas': {
    bgTop: '#0c1a1c',
    bgBottom: '#12272a',
    glow: 'rgba(214, 170, 94, 0.18)',
    glowAlt: 'rgba(54, 118, 108, 0.18)',
    ink: '#f4e6c7',
    muted: '#a6b9b4',
    accent: '#d6aa5e',
    line: 'rgba(214, 170, 94, 0.34)',
    land: 'rgba(214, 170, 94, 0.15)',
    chipBg: 'rgba(214, 170, 94, 0.08)',
    sealBg: '#d6aa5e',
    stampInk: '#e6c077'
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

type StampInput = {
  code: string;
  label: string;
  count: number;
};

// Subtle deterministic archival paper grain overlay (zero external textures).
const drawPaperGrain = (ctx: CanvasRenderingContext2D, W: number, H: number, dark: boolean) => {
  ctx.save();
  let seed = 0x51a7c3;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = dark ? 'rgba(255,244,218,0.032)' : 'rgba(54,42,30,0.032)';
  for (let i = 0; i < 4200; i += 1) {
    const px = rand() * W;
    const py = rand() * H;
    const sz = rand() > 0.72 ? 2 : 1;
    ctx.fillRect(px, py, sz, sz);
  }
  ctx.restore();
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

const fitTitleFont = (ctx: CanvasRenderingContext2D, title: string, maxWidth: number): number => {
  let size = 74;
  while (size > 44) {
    ctx.font = `italic 600 ${size}px Georgia, "Times New Roman", serif`;
    if (ctx.measureText(title).width <= maxWidth) return size;
    size -= 2;
  }
  return 44;
};

const projectPoint = (
  lat: number,
  lon: number,
  x: number,
  y: number,
  w: number,
  h: number
): [number, number] => [
  x + ((lon + 180) / 360) * w,
  y + ((82 - Math.max(-60, Math.min(82, lat))) / 142) * h
];

const drawRouteMapPanel = (
  ctx: CanvasRenderingContext2D,
  t: ThemeTokens,
  style: PassportStyleId,
  routePoints: readonly PassportRoutePoint[],
  rings: ReadonlyArray<WorldRing> | null,
  x: number,
  y: number,
  w: number,
  h: number
) => {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 26);
  ctx.fillStyle = style === 'paper' || style === 'obi-strip' || style === 'air-mail'
    ? 'rgba(92, 74, 54, 0.05)'
    : 'rgba(255, 255, 255, 0.035)';
  ctx.fill();
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.clip();

  // Graticule grid
  ctx.strokeStyle = t.line;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i += 1) {
    const gx = x + (w / 6) * i;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let j = 1; j < 3; j += 1) {
    const gy = y + (h / 3) * j;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Real Natural Earth coastlines
  if (rings && rings.length > 0) {
    drawWorldMapOnCanvas(ctx, rings, x + 16, y + 12, w - 32, h - 24, t.land, t.line);
  }

  // Flight arcs between real listener route points
  if (routePoints.length > 1) {
    ctx.save();
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 6]);
    ctx.globalAlpha = 0.82;
    for (let i = 1; i < routePoints.length; i += 1) {
      const a = routePoints[i - 1]!;
      const b = routePoints[i]!;
      const [x1, y1] = projectPoint(a.lat, a.lon, x + 16, y + 12, w - 32, h - 24);
      const [x2, y2] = projectPoint(b.lat, b.lon, x + 16, y + 12, w - 32, h - 24);
      const mx = (x1 + x2) / 2;
      const my = Math.min(y1, y2) - Math.min(54, Math.hypot(x2 - x1, y2 - y1) * 0.25);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Glowing beacons for each real discovered coordinate
  for (const pt of routePoints) {
    const [px, py] = projectPoint(pt.lat, pt.lon, x + 16, y + 12, w - 32, h - 24);
    ctx.fillStyle = t.glow;
    ctx.beginPath();
    ctx.arc(px, py, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.accent;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = t.bgTop;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
};

const drawStyleArtwork = (
  ctx: CanvasRenderingContext2D,
  style: PassportStyleId,
  t: ThemeTokens,
  W: number,
  H: number
) => {
  ctx.save();
  if (style === 'vinyl-gold') {
    // Luxury LP grooves & gold-foil center label tucked in top-right
    const cx = W - 110;
    const cy = 190;
    ctx.strokeStyle = t.line;
    for (let r = 90; r <= 390; r += 26) {
      ctx.lineWidth = r % 52 === 0 ? 1.8 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.stroke();
  } else if (style === 'aurora-ink') {
    // Flowing boreal aurora ribbons across top band
    const ribbon = (yBase: number, amp: number, color: string, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = 68;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-40, yBase);
      ctx.bezierCurveTo(W * 0.28, yBase - amp, W * 0.62, yBase + amp, W + 40, yBase - amp * 0.6);
      ctx.stroke();
      ctx.restore();
    };
    ribbon(170, 95, '#83d9c3', 0.14);
    ribbon(240, 120, '#7c9cec', 0.11);
  } else if (style === 'night-earth') {
    // Orbital twilight stars & horizon arc
    ctx.fillStyle = t.ink;
    const stars = [
      [810, 110, 2.2], [900, 160, 1.8], [970, 92, 2.6], [740, 190, 1.5],
      [860, 240, 1.6], [960, 275, 2.0], [690, 120, 1.4], [1010, 190, 1.5]
    ];
    for (const [sx, sy, sr] of stars) {
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(sx!, sy!, sr!, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W - 80, 260, 290, Math.PI * 0.65, Math.PI * 1.45);
    ctx.stroke();
  } else {
    // Vintage airmail corner ticks & circular compass rings
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 1.6;
    for (const r of [125, 190, 260, 340]) {
      ctx.beginPath();
      ctx.arc(W - 120, 195, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Subtle airmail diagonal ticks along top border
    ctx.fillStyle = t.accent;
    ctx.globalAlpha = 0.35;
    for (let sx = 96; sx < W - 120; sx += 52) {
      ctx.fillRect(sx, 50, 24, 6);
    }
  }
  ctx.restore();
};

const drawPostmarkSeal = (
  ctx: CanvasRenderingContext2D,
  t: ThemeTokens,
  x: number,
  y: number,
  period: string,
  serialCode: string
) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.16);
  ctx.strokeStyle = t.stampInk;
  ctx.globalAlpha = 0.68;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = t.stampInk;
  ctx.textAlign = 'center';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('RADIOATLAS', 0, -22);
  ctx.font = '700 15px Georgia, "Times New Roman", serif';
  ctx.fillText(period.slice(0, 12).toUpperCase(), 0, 5);
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.fillText(serialCode, 0, 27);
  ctx.restore();
};

const renderObiStripEdition = (
  ctx: CanvasRenderingContext2D,
  passport: MusicPassportSummary,
  options: { style: PassportStyleId; month: PassportMonthRecap | null; labels: PassportCanvasLabels },
  rings: ReadonlyArray<WorldRing> | null,
  W: number,
  H: number
): Promise<Blob | null> => {
  const t = STYLE_TOKENS['obi-strip'];
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t.bgTop);
  grad.addColorStop(1, t.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Half-peeking grooved vinyl disc from top-right (cleared cleanly from title)
  ctx.save();
  const vx = W - 64;
  const vy = 228;
  const vr = 222;
  ctx.fillStyle = '#171514';
  ctx.beginPath();
  ctx.arc(vx, vy, vr, 0, Math.PI * 2);
  ctx.fill();
  for (let r = 92; r < vr - 10; r += 12) {
    ctx.strokeStyle = r % 36 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(vx, vy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#c63928';
  ctx.beginPath();
  ctx.arc(vx, vy, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,243,221,0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(vx, vy, 63, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff3dd';
  ctx.textAlign = 'center';
  ctx.font = '800 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('SIDE A', vx, vy - 16);
  const findsVal = options.month ? options.month.findCount : passport.totalFinds;
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText(String(findsVal), vx, vy + 24);
  ctx.restore();

  // Vermilion vertical Obi band along left edge
  const obiW = 128;
  ctx.fillStyle = '#c63928';
  ctx.fillRect(0, 0, obiW, H);
  ctx.save();
  ctx.translate(68, H / 2 - 40);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#fff6e8';
  ctx.textAlign = 'center';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('RADIOATLAS  ·  33⅓ RPM  ·  STEREO EDITION', 0, 10);
  ctx.restore();
  ctx.fillStyle = '#fff6e8';
  ctx.fillRect(28, H - 140, 72, 2);
  ctx.font = '700 22px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(passport.serialCode.split('·')[1]?.trim() || 'JP', obiW / 2, H - 96);

  const x0 = obiW + 70;
  const contentW = W - x0 - 70;
  const titleMaxW = W - vx + 0 - x0 + 0;
  const safeTitleW = Math.min(contentW - 260, W - vr - x0 - 80);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#c63928';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('JAPANESE PRESS · LP', x0, 120);
  ctx.fillStyle = t.muted;
  ctx.font = '600 20px ui-monospace, monospace';
  ctx.fillText(passport.serialCode, x0, 156);

  const titleText = options.month ? options.month.label : options.labels.title;
  ctx.fillStyle = t.ink;
  ctx.font = '700 58px Georgia, serif';
  const titleLines = wrapText(ctx, titleText, Math.max(360, safeTitleW), 2);
  void titleMaxW;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, x0, 265 + idx * 68);
  });

  // Bold LP jacket stats band
  const countriesVal = options.month ? options.month.countryCount : passport.countries.length;
  const citiesVal = options.month ? options.month.cityCount : passport.uniqueCityCount;
  ctx.fillStyle = t.ink;
  ctx.fillRect(x0, 446, contentW, 5);
  ctx.fillRect(x0, 588, contentW, 2);

  const colW = contentW / 3;
  [
    { v: String(countriesVal), l: options.labels.countries },
    { v: String(citiesVal), l: options.labels.cities },
    { v: String(findsVal), l: options.labels.finds }
  ].forEach((s, i) => {
    const sx = x0 + i * colW;
    ctx.fillStyle = t.ink;
    ctx.font = '700 72px Georgia, serif';
    ctx.fillText(s.v, sx, 530);
    ctx.fillStyle = t.muted;
    ctx.font = '700 19px system-ui, -apple-system, sans-serif';
    ctx.fillText(s.l.toUpperCase(), sx, 566);
  });

  // Tracklist credits
  const topStation = options.month?.topStationName || passport.topStations[0]?.stationName || '—';
  const topTrack = options.month?.topTrack || passport.topStations[0]?.latestTrack || '—';

  ctx.fillStyle = '#c63928';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText(`A1 · ${options.labels.topStation.toUpperCase()}`, x0, 650);
  ctx.fillStyle = t.ink;
  ctx.font = '700 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(wrapText(ctx, topStation, contentW, 1)[0] ?? '—', x0, 704);

  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x0, 738);
  ctx.lineTo(x0 + contentW, 738);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#c63928';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText(`A2 · ${options.labels.signatureTrack.toUpperCase()}`, x0, 788);
  ctx.fillStyle = t.ink;
  ctx.font = 'italic 600 38px Georgia, serif';
  wrapText(ctx, topTrack, contentW, 2).forEach((line, i) => {
    ctx.fillText(line, x0, 842 + i * 48);
  });

  // Route atlas at bottom
  const routePoints = options.month ? options.month.routePoints : passport.routePoints;
  drawRouteMapPanel(ctx, t, 'obi-strip', routePoints, rings, x0, 948, contentW, 250);

  ctx.fillStyle = t.muted;
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.footer, x0, H - 72);
  drawPaperGrain(ctx, W, H, false);

  return new Promise<Blob | null>((resolve) => {
    ctx.canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
};

const renderAirMailEdition = (
  ctx: CanvasRenderingContext2D,
  passport: MusicPassportSummary,
  options: { style: PassportStyleId; month: PassportMonthRecap | null; labels: PassportCanvasLabels },
  rings: ReadonlyArray<WorldRing> | null,
  W: number,
  H: number
): Promise<Blob | null> => {
  const t = STYLE_TOKENS['air-mail'];
  ctx.fillStyle = t.bgTop;
  ctx.fillRect(0, 0, W, H);

  // Diagonal crimson & navy airmail chevrons top & bottom
  const drawChevronBand = (y: number, h: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, h);
    ctx.clip();
    for (let sx = -h; sx < W + h; sx += 96) {
      ctx.fillStyle = '#b6362c';
      ctx.beginPath();
      ctx.moveTo(sx, y + h);
      ctx.lineTo(sx + 28, y);
      ctx.lineTo(sx + 60, y);
      ctx.lineTo(sx + 32, y + h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#1d3b66';
      ctx.beginPath();
      ctx.moveTo(sx + 48, y + h);
      ctx.lineTo(sx + 76, y);
      ctx.lineTo(sx + 108, y);
      ctx.lineTo(sx + 80, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
  drawChevronBand(0, 38);
  drawChevronBand(H - 38, 38);

  // Navy Par Avion label (auto-sized with crisp symmetric padding)
  const badgeText = 'PAR AVION · BY AIR MAIL';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 48;
  ctx.fillStyle = '#1d3b66';
  ctx.fillRect(80, 96, badgeW, 56);
  ctx.fillStyle = '#fcf7eb';
  ctx.fillText(badgeText, 104, 134);

  ctx.fillStyle = t.muted;
  ctx.font = '700 22px ui-monospace, monospace';
  ctx.fillText(passport.serialCode, 80, 194);
  if (options.month) {
    ctx.fillStyle = '#b6362c';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(options.month.label.toUpperCase(), 80, 234);
  }

  const titleSize = fitTitleFont(ctx, options.labels.title, 620);
  ctx.fillStyle = '#1d3b66';
  ctx.font = `italic 700 ${Math.min(titleSize, 66)}px Georgia, serif`;
  ctx.fillText(options.labels.title, 80, 326);

  // Perforated Swiss typographic postage stamp top-right
  ctx.save();
  ctx.translate(W - 196, 194);
  ctx.rotate(0.055);
  ctx.fillStyle = '#fdf6e6';
  ctx.fillRect(-92, -110, 184, 220);
  ctx.strokeStyle = '#1d3b66';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(-92, -110, 184, 220);
  ctx.setLineDash([]);
  ctx.strokeRect(-76, -94, 152, 188);
  ctx.strokeStyle = '#b6362c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-64, -58);
  ctx.lineTo(64, -58);
  ctx.stroke();
  ctx.fillStyle = '#1d3b66';
  ctx.textAlign = 'center';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('AIR MAIL', 0, -70);
  ctx.fillStyle = '#b6362c';
  ctx.font = '700 72px Georgia, serif';
  ctx.fillText('75', 0, 8);
  ctx.fillStyle = '#1d3b66';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('STARS ★', 0, 34);
  ctx.fillRect(-68, 48, 136, 38);
  ctx.fillStyle = '#fdf6e6';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText(passport.serialCode.split('·')[1]?.trim() || 'ATLAS', 0, 74);
  // Subtle wavy postal cancellation lines
  ctx.strokeStyle = 'rgba(29, 59, 102, 0.28)';
  ctx.lineWidth = 2;
  for (const wy of [-32, -18, -4]) {
    ctx.beginPath();
    ctx.moveTo(-112, wy);
    ctx.bezierCurveTo(-72, wy - 10, -40, wy + 10, -6, wy);
    ctx.stroke();
  }
  ctx.restore();

  // Flight manifest grid
  const countriesVal = options.month ? options.month.countryCount : passport.countries.length;
  const citiesVal = options.month ? options.month.cityCount : passport.uniqueCityCount;
  const findsVal = options.month ? options.month.findCount : passport.totalFinds;
  const gridX = 80;
  const gridY = 392;
  const gridW = W - 160;
  const gridH = 148;
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  ctx.fillRect(gridX, gridY, gridW, gridH);
  ctx.strokeStyle = '#1d3b66';
  ctx.lineWidth = 3;
  ctx.strokeRect(gridX, gridY, gridW, gridH);

  const colW = gridW / 3;
  [
    { v: String(countriesVal), l: options.labels.countries },
    { v: String(citiesVal), l: options.labels.cities },
    { v: String(findsVal), l: options.labels.finds }
  ].forEach((s, i) => {
    const cx = gridX + i * colW;
    if (i > 0) {
      ctx.beginPath();
      ctx.moveTo(cx, gridY);
      ctx.lineTo(cx, gridY + gridH);
      ctx.stroke();
    }
    ctx.fillStyle = '#1d3b66';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(s.l.toUpperCase(), cx + 26, gridY + 42);
    ctx.fillStyle = '#b6362c';
    ctx.font = '800 68px ui-monospace, monospace';
    ctx.fillText(s.v, cx + 26, gridY + 118);
  });

  // Route atlas
  const routePoints = options.month ? options.month.routePoints : passport.routePoints;
  drawRouteMapPanel(ctx, t, 'air-mail', routePoints, rings, 80, 582, W - 160, 260);

  // Visa stamps
  const stamps: StampInput[] = (options.month ? options.month.countryStamps : passport.countries)
    .slice(0, 6)
    .map((c) => ({ code: c.countryCode || 'WL', label: c.countryLabel, count: c.findCount }));
  let sx = 80;
  let sy = 886;
  stamps.forEach((stamp, idx) => {
    ctx.font = '700 21px ui-monospace, monospace';
    const text = `${stamp.code} · ${stamp.label}`;
    const w = Math.min(ctx.measureText(text).width + 76, W - 160);
    if (sx + w > W - 80 && sx > 80) {
      sx = 80;
      sy += 74;
    }
    ctx.save();
    ctx.translate(sx + w / 2, sy + 26);
    ctx.rotate(idx % 2 === 0 ? -0.035 : 0.03);
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(-w / 2, -26, w, 52);
    ctx.strokeStyle = '#b6362c';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-w / 2, -26, w, 52);
    ctx.setLineDash([]);
    ctx.fillStyle = '#1d3b66';
    ctx.textAlign = 'left';
    ctx.fillText(text, -w / 2 + 16, 8);
    ctx.fillStyle = '#b6362c';
    ctx.textAlign = 'right';
    ctx.fillText(`×${stamp.count}`, w / 2 - 14, 8);
    ctx.restore();
    sx += w + 18;
  });

  // Ticket stub footer
  const stubY = 1044;
  ctx.strokeStyle = '#1d3b66';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(80, stubY);
  ctx.lineTo(W - 80, stubY);
  ctx.stroke();
  ctx.setLineDash([]);

  const topStation = options.month?.topStationName || passport.topStations[0]?.stationName || '—';
  const topTrack = options.month?.topTrack || passport.topStations[0]?.latestTrack || '—';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#b6362c';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(options.labels.topStation.toUpperCase(), 80, stubY + 52);
  ctx.fillStyle = '#1d3b66';
  ctx.font = '700 36px system-ui, sans-serif';
  ctx.fillText(wrapText(ctx, topStation, 420, 1)[0] ?? '—', 80, stubY + 102);

  ctx.fillStyle = '#b6362c';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(options.labels.signatureTrack.toUpperCase(), 540, stubY + 52);
  ctx.fillStyle = '#1d3b66';
  ctx.font = 'italic 600 32px Georgia, serif';
  wrapText(ctx, topTrack, 460, 2).forEach((line, i) => {
    ctx.fillText(line, 540, stubY + 100 + i * 40);
  });

  ctx.fillStyle = t.muted;
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(options.labels.footer, 80, H - 72);
  drawPaperGrain(ctx, W, H, false);

  return new Promise<Blob | null>((resolve) => {
    ctx.canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
};

const renderBrassAtlasEdition = (
  ctx: CanvasRenderingContext2D,
  passport: MusicPassportSummary,
  options: { style: PassportStyleId; month: PassportMonthRecap | null; labels: PassportCanvasLabels },
  rings: ReadonlyArray<WorldRing> | null,
  W: number,
  H: number
): Promise<Blob | null> => {
  const t = STYLE_TOKENS['brass-atlas'];
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t.bgTop);
  grad.addColorStop(1, t.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Outer double brass nautical border + corner brackets
  ctx.strokeStyle = 'rgba(214, 170, 94, 0.56)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, W - 84, H - 84);
  ctx.strokeStyle = 'rgba(214, 170, 94, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(58, 58, W - 116, H - 116);

  const bracket = (x: number, y: number, dx: number, dy: number) => {
    ctx.strokeStyle = '#d6aa5e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + dx * 42, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * 42);
    ctx.stroke();
  };
  bracket(42, 42, 1, 1);
  bracket(W - 42, 42, -1, 1);
  bracket(42, H - 42, 1, -1);
  bracket(W - 42, H - 42, -1, -1);

  // 16-point geometric brass compass rose in top-right
  ctx.save();
  ctx.translate(W - 210, 210);
  ctx.strokeStyle = 'rgba(214, 170, 94, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, 102, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 16; i += 1) {
    const major = i % 4 === 0;
    const mid = i % 2 === 0 && !major;
    const outer = major ? 112 : mid ? 82 : 56;
    ctx.save();
    ctx.rotate((i * Math.PI) / 8);
    ctx.fillStyle = major ? 'rgba(214,170,94,0.85)' : mid ? 'rgba(214,170,94,0.5)' : 'rgba(214,170,94,0.28)';
    ctx.beginPath();
    ctx.moveTo(0, -outer);
    ctx.lineTo(10, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(214,170,94,0.18)';
    ctx.beginPath();
    ctx.moveTo(0, -outer);
    ctx.lineTo(-10, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#d6aa5e';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0c1a1c';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Header
  ctx.fillStyle = '#d6aa5e';
  ctx.font = '700 21px ui-monospace, monospace';
  ctx.fillText('TELEGRAPH CHART · BRASS & INK', 96, 132);
  ctx.fillStyle = t.muted;
  ctx.font = '600 20px ui-monospace, monospace';
  ctx.fillText(passport.serialCode, 96, 170);

  if (options.month) {
    ctx.fillStyle = '#d6aa5e';
    ctx.font = '600 24px ui-monospace, monospace';
    ctx.fillText(options.month.label.toUpperCase(), 96, 226);
  }

  const titleSize = fitTitleFont(ctx, options.labels.title, 580);
  ctx.fillStyle = t.ink;
  ctx.font = `italic 600 ${Math.min(titleSize, 66)}px Georgia, serif`;
  ctx.fillText(options.labels.title, 96, 316);

  // Monospace telemetry stats strip
  const countriesVal = options.month ? options.month.countryCount : passport.countries.length;
  const citiesVal = options.month ? options.month.cityCount : passport.uniqueCityCount;
  const findsVal = options.month ? options.month.findCount : passport.totalFinds;

  ctx.strokeStyle = 'rgba(214, 170, 94, 0.36)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 382);
  ctx.lineTo(W - 96, 382);
  ctx.moveTo(96, 540);
  ctx.lineTo(W - 96, 540);
  ctx.stroke();

  const colW = (W - 192) / 3;
  [
    { tag: 'LAT', v: String(countriesVal).padStart(2, '0'), l: options.labels.countries },
    { tag: 'LON', v: String(citiesVal).padStart(2, '0'), l: options.labels.cities },
    { tag: 'LOG', v: String(findsVal).padStart(2, '0'), l: options.labels.finds }
  ].forEach((s, i) => {
    const sx = 96 + i * colW;
    ctx.fillStyle = '#d6aa5e';
    ctx.font = '700 18px ui-monospace, monospace';
    ctx.fillText(`${s.tag} · ${s.l.toUpperCase()}`, sx, 424);
    ctx.fillStyle = t.ink;
    ctx.font = '700 76px ui-monospace, monospace';
    ctx.fillText(s.v, sx, 512);
  });

  // Route atlas chart
  const routePoints = options.month ? options.month.routePoints : passport.routePoints;
  drawRouteMapPanel(ctx, t, 'brass-atlas', routePoints, rings, 96, 586, W - 192, 310);

  // Credits + embossed brass wax seal
  const topStation = options.month?.topStationName || passport.topStations[0]?.stationName || '—';
  const topTrack = options.month?.topTrack || passport.topStations[0]?.latestTrack || '—';

  ctx.fillStyle = '#d6aa5e';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText(options.labels.topStation.toUpperCase(), 96, 982);
  ctx.fillStyle = t.ink;
  ctx.font = '700 42px system-ui, sans-serif';
  ctx.fillText(wrapText(ctx, topStation, W - 360, 1)[0] ?? '—', 96, 1036);

  ctx.fillStyle = '#d6aa5e';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText(options.labels.signatureTrack.toUpperCase(), 96, 1106);
  ctx.fillStyle = t.ink;
  ctx.font = 'italic 600 36px Georgia, serif';
  wrapText(ctx, topTrack, W - 360, 2).forEach((line, i) => {
    ctx.fillText(line, 96, 1158 + i * 44);
  });

  // Wax seal
  ctx.save();
  ctx.translate(W - 180, 1074);
  const sealGrad = ctx.createRadialGradient(-20, -20, 8, 0, 0, 74);
  sealGrad.addColorStop(0, '#ebd08a');
  sealGrad.addColorStop(1, '#a97b32');
  ctx.fillStyle = sealGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(26,21,12,0.3)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1a150c';
  ctx.textAlign = 'center';
  ctx.font = '900 16px ui-monospace, monospace';
  ctx.fillText('ATLAS', 0, -8);
  ctx.font = '700 28px Georgia, serif';
  ctx.fillText('★', 0, 26);
  ctx.restore();

  ctx.fillStyle = t.muted;
  ctx.font = '600 20px ui-monospace, monospace';
  ctx.fillText(options.labels.footer, 96, H - 84);
  drawPaperGrain(ctx, W, H, true);

  return new Promise<Blob | null>((resolve) => {
    ctx.canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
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

  const rings = await loadWorldRings().catch(() => null);

  if (options.style === 'obi-strip') return renderObiStripEdition(ctx, passport, options, rings, W, H);
  if (options.style === 'air-mail') return renderAirMailEdition(ctx, passport, options, rings, W, H);
  if (options.style === 'brass-atlas') return renderBrassAtlasEdition(ctx, passport, options, rings, W, H);

  const t = STYLE_TOKENS[options.style] ?? STYLE_TOKENS.paper;

  // Base gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t.bgTop);
  grad.addColorStop(1, t.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Dual atmospheric glows
  const rad1 = ctx.createRadialGradient(W * 0.85, H * 0.14, 30, W * 0.85, H * 0.14, 620);
  rad1.addColorStop(0, t.glow);
  rad1.addColorStop(1, 'transparent');
  ctx.fillStyle = rad1;
  ctx.fillRect(0, 0, W, H);

  const rad2 = ctx.createRadialGradient(W * 0.12, H * 0.88, 30, W * 0.12, H * 0.88, 520);
  rad2.addColorStop(0, t.glowAlt);
  rad2.addColorStop(1, 'transparent');
  ctx.fillStyle = rad2;
  ctx.fillRect(0, 0, W, H);

  // Style-specific artwork
  drawStyleArtwork(ctx, options.style, t, W, H);

  // Double passport frame
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 40);
  ctx.stroke();
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 32);
  ctx.stroke();

  // Header brand + serial + optional month
  ctx.fillStyle = t.accent;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.brand.toUpperCase(), 96, 126);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = t.muted;
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(passport.serialCode, W - 96, 126);
  ctx.restore();

  if (options.month) {
    ctx.fillStyle = t.muted;
    ctx.font = '600 23px system-ui, -apple-system, sans-serif';
    ctx.fillText(options.month.label.toUpperCase(), 96, 168);
  }

  // Auto-fitted title (never clips on the right edge)
  const titleSize = fitTitleFont(ctx, options.labels.title, W - 192);
  ctx.fillStyle = t.ink;
  ctx.font = `italic 600 ${titleSize}px Georgia, "Times New Roman", serif`;
  ctx.fillText(options.labels.title, 96, options.month ? 268 : 244);

  // Divider
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(96, 306);
  ctx.lineTo(W - 96, 306);
  ctx.stroke();

  // Key stats row (strictly month-scoped when month is selected)
  const countriesVal = options.month ? options.month.countryCount : passport.countries.length;
  const citiesVal = options.month ? options.month.cityCount : passport.uniqueCityCount;
  const findsVal = options.month ? options.month.findCount : passport.totalFinds;

  const stats = [
    { value: String(countriesVal), label: options.labels.countries },
    { value: String(citiesVal), label: options.labels.cities },
    { value: String(findsVal), label: options.labels.finds }
  ];
  const colW = (W - 192) / 3;
  stats.forEach((stat, idx) => {
    const x = 96 + idx * colW;
    ctx.fillStyle = t.ink;
    ctx.font = '700 80px Georgia, "Times New Roman", serif';
    ctx.fillText(stat.value, x, 412);
    ctx.fillStyle = t.muted;
    ctx.font = '650 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(stat.label.toUpperCase(), x, 450);
  });

  // Collector world route map panel
  const routePoints = options.month ? options.month.routePoints : passport.routePoints;
  drawRouteMapPanel(ctx, t, options.style, routePoints, rings, 96, 488, W - 192, 232);

  // Tilted passport visa stamps
  const stamps: StampInput[] = options.month
    ? options.month.countryStamps.slice(0, 6).map((c) => ({
        code: c.countryCode || 'WL',
        label: c.countryLabel,
        count: c.findCount
      }))
    : passport.countries.slice(0, 6).map((c) => ({
        code: c.countryCode || 'WL',
        label: c.countryLabel,
        count: c.findCount
      }));

  let stampX = 96;
  let stampY = 766;
  const maxStampX = W - 96;
  const angles = [-0.045, 0.035, -0.025, 0.04, -0.03, 0.025];
  stamps.forEach((stamp, idx) => {
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    const text = `${stamp.code} · ${stamp.label}`;
    const w = Math.min(ctx.measureText(text).width + 78, W - 192);
    if (stampX + w > maxStampX && stampX > 96) {
      stampX = 96;
      stampY += 76;
    }
    ctx.save();
    ctx.translate(stampX + w / 2, stampY + 28);
    ctx.rotate(angles[idx % angles.length]!);
    ctx.fillStyle = t.chipBg;
    drawRoundedRect(ctx, -w / 2, -28, w, 56, 14);
    ctx.fill();
    ctx.strokeStyle = t.stampInk;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = t.ink;
    ctx.textAlign = 'left';
    ctx.fillText(text, -w / 2 + 18, 8);
    ctx.fillStyle = t.accent;
    ctx.textAlign = 'right';
    ctx.fillText(`×${stamp.count}`, w / 2 - 16, 8);
    ctx.restore();
    stampX += w + 18;
  });

  // Top station & signature track panel
  const cardTop = Math.max(914, stampY + 96);
  const cardHeight = 296;
  ctx.fillStyle = t.chipBg;
  drawRoundedRect(ctx, 96, cardTop, W - 192, cardHeight, 30);
  ctx.fill();
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const topStation = options.month?.topStationName || passport.topStations[0]?.stationName || '—';
  const topTrack = options.month?.topTrack || passport.topStations[0]?.latestTrack || '—';

  ctx.fillStyle = t.accent;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.topStation.toUpperCase(), 140, cardTop + 62);

  ctx.fillStyle = t.ink;
  ctx.font = '700 42px system-ui, -apple-system, sans-serif';
  const stationLines = wrapText(ctx, topStation, W - 440, 1);
  ctx.fillText(stationLines[0] ?? '—', 140, cardTop + 116);

  ctx.fillStyle = t.accent;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.signatureTrack.toUpperCase(), 140, cardTop + 182);

  ctx.fillStyle = t.ink;
  ctx.font = 'italic 600 36px Georgia, "Times New Roman", serif';
  const trackLines = wrapText(ctx, topTrack, W - 440, 2);
  trackLines.forEach((line, i) => {
    ctx.fillText(line, 140, cardTop + 232 + i * 44);
  });

  // Circular postmark seal on right side of highlight panel
  drawPostmarkSeal(
    ctx,
    t,
    W - 210,
    cardTop + cardHeight / 2,
    options.month?.label || 'ALL TIME',
    passport.serialCode
  );

  // Footer
  ctx.fillStyle = t.muted;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(options.labels.footer, 96, H - 84);
  drawPaperGrain(ctx, W, H, options.style !== 'paper');

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
};
