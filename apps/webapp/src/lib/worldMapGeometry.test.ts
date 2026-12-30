import { describe, expect, it } from 'vitest';
import {
  buildEquirectangularSvgPath,
  buildLocalChartData,
  formatCoordsLabel,
  loadWorldRings,
  peekWorldRings
} from './worldMapGeometry';

describe('worldMapGeometry', () => {
  it('loads real Natural Earth coastline rings lazily and caches them', async () => {
    const rings = await loadWorldRings();
    expect(rings.length).toBeGreaterThan(100);
    expect(peekWorldRings()).toBe(rings);

    const worldPath = buildEquirectangularSvgPath(rings, 360, 142);
    expect(worldPath.startsWith('M')).toBe(true);
    expect(worldPath.endsWith('Z')).toBe(true);
    expect(worldPath.length).toBeGreaterThan(5000);

    // Ensure no extracted ring crosses the ±180° antimeridian (prevents horizontal wrap stripes).
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i += 1) {
        expect(Math.abs(ring[i]![0] - ring[i - 1]![0])).toBeLessThanOrEqual(180);
      }
    }
  });

  it('builds a local coordinate chart around Tokyo with real coastlines and graticule', async () => {
    const rings = await loadWorldRings();
    const chart = buildLocalChartData(rings, 35.68, 139.65, 36, 400, 220);
    expect(chart.landPath.length).toBeGreaterThan(50);
    expect(chart.graticulePaths.length).toBeGreaterThan(2);
    expect(chart.pinX).toBeCloseTo(200, 1);
    expect(chart.pinY).toBeCloseTo(110, 1);
    expect(chart.coordsLabel).toBe("35°41'N · 139°39'E");
  });

  it('formats coordinates with hemispheres', () => {
    expect(formatCoordsLabel(-22.91, -43.17)).toBe("22°55'S · 43°10'W");
    expect(formatCoordsLabel(55.75, 37.62)).toBe("55°45'N · 37°37'E");
  });
});
