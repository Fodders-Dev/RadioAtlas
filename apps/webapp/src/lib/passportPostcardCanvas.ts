import type {
  MusicPassportSummary,
  PassportMonthRecap,
  PassportRoutePoint,
  PassportStyleId
} from './musicPassport';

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

// Lightweight stylized continental silhouettes in equirectangular lon/lat degrees.
const CONTINENT_SILHOUETTES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // North America
  [[-168, 66], [-140, 70], [-95, 70], [-60, 52], [-75, 36], [-81, 25], [-98, 22], [-86, 14], [-80, 9], [-92, 15], [-108, 24], [-125, 48], [-152, 60]],
  // South America
  [[-80, 10], [-60, 5], [-36, -6], [-42, -23], [-54, -35], [-66, -54], [-74, -44], [-72, -18], [-81, -4]],
  // Europe & Eurasia
  [[-10, 36], [-8, 44], [0, 50], [10, 58], [26, 70], [60, 72], [115, 74], [170, 66], [148, 52], [130, 38], [120, 22], [104, 10], [88, 22], [72, 20], [56, 26], [38, 32], [26, 40], [14, 38]],
  // Africa
  [[-16, 16], [-10, 34], [12, 36], [32, 30], [44, 12], [50, 4], [40, -16], [28, -34], [18, -34], [12, -16], [8, 4], [-8, 5]],
  // Australia
  [[114, -22], [132, -12], [150, -20], [152, -34], [138, -36], [116, -34]]
];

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
  x: number,
  y: number,
  w: number,
  h: number
) => {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 26);
  ctx.fillStyle = style === 'paper' ? 'rgba(92, 74, 54, 0.05)' : 'rgba(255, 255, 255, 0.035)';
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

  // Stylized landmass silhouettes
  ctx.fillStyle = t.land;
  for (const poly of CONTINENT_SILHOUETTES) {
    ctx.beginPath();
    poly.forEach(([lon, lat], idx) => {
      const [px, py] = projectPoint(lat, lon, x + 16, y + 12, w - 32, h - 24);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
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
  drawRouteMapPanel(ctx, t, options.style, routePoints, 96, 488, W - 192, 232);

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

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
};
