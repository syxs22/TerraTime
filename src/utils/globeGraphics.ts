import { geoBounds, geoContains } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';

export interface StarPoint {
  id: number;
  x: number;
  y: number;
  r: number;
  opacity: number;
  color: string;
}

export interface SunLightProjection {
  /** Normalized X in viewer space (-1 = left, +1 = right) */
  x: number;
  /** Normalized Y in viewer space (-1 = top, +1 = bottom) */
  y: number;
  /** Normalized Z toward viewer (+1 = front-lit, -1 = back-lit) */
  z: number;
  /** SVG focal X percentage (0..100) clamped inside the sphere */
  fxPercent: number;
  /** SVG focal Y percentage (0..100) clamped inside the sphere */
  fyPercent: number;
  /** Intensity factor 0..1 indicating how much of the visible hemisphere is sunlit */
  frontLitFactor: number;
}

export interface OrbitalTick {
  deg: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
}

export interface IndexedCountryFeature<P = { name?: string }> {
  key: string;
  name: string;
  feature: Feature<Geometry, P>;
  bounds: [[number, number], [number, number]];
}

export interface StageFitTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Computes the uniform letterbox transform (`preserveAspectRatio="xMidYMid meet"`)
 * mapping a logical `logicalWidth x logicalHeight` stage into `containerWidth x containerHeight`.
 */
export function computeStageFitTransform(
  containerWidth: number,
  containerHeight: number,
  logicalWidth: number,
  logicalHeight: number
): StageFitTransform {
  if (containerWidth <= 0 || containerHeight <= 0 || logicalWidth <= 0 || logicalHeight <= 0) {
    return { scale: 1, offsetX: 0, offsetY: 0 };
  }
  const scale = Math.min(containerWidth / logicalWidth, containerHeight / logicalHeight);
  const offsetX = (containerWidth - logicalWidth * scale) / 2;
  const offsetY = (containerHeight - logicalHeight * scale) / 2;
  return { scale, offsetX, offsetY };
}

/**
 * Precomputes spherical bounding boxes for fast O(1)-filtered country hit-testing
 * over high-resolution vector polygons without keeping thousands of SVG DOM nodes.
 */
export function buildCountryHitIndex<P extends { name?: string }>(
  features: Array<Feature<Geometry, P>>
): Array<IndexedCountryFeature<P>> {
  return features.map((feat, idx) => ({
    key: `${feat.id ?? 'c'}-${idx}`,
    name: feat.properties?.name || `Region ${idx}`,
    feature: feat,
    bounds: geoBounds(feat),
  }));
}

/**
 * Returns the first country feature containing `[lon, lat]`, handling
 * antimeridian-crossing bounding boxes (`minLon > maxLon`).
 */
export function findCountryAtPoint<P extends { name?: string }>(
  index: Array<IndexedCountryFeature<P>>,
  lon: number,
  lat: number
): IndexedCountryFeature<P> | null {
  for (let i = 0; i < index.length; i++) {
    const item = index[i];
    const [[minLon, minLat], [maxLon, maxLat]] = item.bounds;
    if (lat < minLat - 0.1 || lat > maxLat + 0.1) continue;
    const lonMatch =
      minLon <= maxLon
        ? lon >= minLon - 0.1 && lon <= maxLon + 0.1
        : lon >= minLon - 0.1 || lon <= maxLon + 0.1;
    if (!lonMatch) continue;
    if (geoContains(item.feature, [lon, lat])) {
      return item;
    }
  }
  return null;
}

/**
 * Projects the subsolar geographic coordinate onto the viewer's orthographic
 * globe plane given d3-geo's current `[lambda, phi, gamma]` rotation.
 */
export function computeSunLightDirection(
  subsolar: { lat: number; lon: number },
  globeRotation: [number, number, number]
): SunLightProjection {
  const d2r = Math.PI / 180;
  const subLat = subsolar.lat * d2r;
  const subLon = subsolar.lon * d2r;

  // Camera center geographic coordinate is (-rotLon, -rotLat)
  const camLon = -globeRotation[0] * d2r;
  const camLat = -globeRotation[1] * d2r;

  const dLon = subLon - camLon;

  // Orthographic projection of unit vector on sphere onto camera tangent plane
  const x = Math.cos(subLat) * Math.sin(dLon);
  const y = -(
    Math.cos(camLat) * Math.sin(subLat) -
    Math.sin(camLat) * Math.cos(subLat) * Math.cos(dLon)
  );
  const z =
    Math.sin(camLat) * Math.sin(subLat) +
    Math.cos(camLat) * Math.cos(subLat) * Math.cos(dLon);

  // Clamp focal offset inside sphere so radial gradient creates smooth 3D highlight
  const clampScale = 34;
  const fxPercent = Number((50 + Math.max(-1, Math.min(1, x)) * clampScale).toFixed(2));
  const fyPercent = Number((50 + Math.max(-1, Math.min(1, y)) * clampScale).toFixed(2));
  const frontLitFactor = Number(Math.max(0, Math.min(1, (z + 0.35) / 1.35)).toFixed(3));

  return { x, y, z, fxPercent, fyPercent, frontLitFactor };
}

/**
 * Generates a deterministic deep-space starfield for the 3D Globe backdrop.
 */
export function generateStarfield(
  count: number,
  width: number,
  height: number
): StarPoint[] {
  const stars: StarPoint[] = [];
  const palette = ['#F8FAFC', '#E0F2FE', '#FEF3C7', '#CBD5E1', '#BAE6FD'];

  // Deterministic LCG seeded for consistent astronomical rendering
  let seed = 42197;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const x = Number((nextRand() * width).toFixed(1));
    const y = Number((nextRand() * height).toFixed(1));
    const mag = nextRand();
    const r = Number((0.45 + Math.pow(mag, 2.2) * 1.35).toFixed(2));
    const opacity = Number((0.18 + mag * 0.62).toFixed(2));
    const color = palette[i % palette.length];
    stars.push({ id: i, x, y, r, opacity, color });
  }

  return stars;
}

/**
 * Generates precision azimuth bezel ticks around the 3D globe perimeter.
 */
export function computeOrbitalTicks(
  cx: number,
  cy: number,
  radius: number,
  stepDeg = 15
): OrbitalTick[] {
  const ticks: OrbitalTick[] = [];
  const d2r = Math.PI / 180;
  for (let deg = 0; deg < 360; deg += stepDeg) {
    const rad = (deg - 90) * d2r;
    const major = deg % 90 === 0;
    const medium = deg % 45 === 0;
    const innerR = radius;
    const outerR = radius + (major ? 7 : medium ? 5 : 3);
    ticks.push({
      deg,
      x1: Number((cx + Math.cos(rad) * innerR).toFixed(2)),
      y1: Number((cy + Math.sin(rad) * innerR).toFixed(2)),
      x2: Number((cx + Math.cos(rad) * outerR).toFixed(2)),
      y2: Number((cy + Math.sin(rad) * outerR).toFixed(2)),
      major,
    });
  }
  return ticks;
}

/**
 * Quantizes an epoch timestamp into discrete buckets (default 15s) so heavy
 * global terminator and 100+ city solar ephemeris math skips redundant 1Hz work.
 */
export function quantizeSolarBucketMs(timeMs: number, bucketMs = 15000): number {
  if (!Number.isFinite(timeMs) || bucketMs <= 0) return timeMs;
  return Math.floor(timeMs / bucketMs) * bucketMs;
}

export interface LabelCandidate {
  id: string;
  x: number;
  y: number;
  text: string;
  priority: number;
}

/**
 * Resolves screen-space label collisions so dense city clusters (e.g. London/Paris/Berlin,
 * New Delhi/Kathmandu) never render overlapping text at low zoom while preserving
 * selected and pinned city labels.
 */
export function selectVisibleCityLabels(candidates: LabelCandidate[]): Set<string> {
  const ordered = [...candidates].sort((a, b) => b.priority - a.priority);
  const placed: Array<[number, number, number, number]> = [];
  const visibleIds = new Set<string>();

  for (let i = 0; i < ordered.length; i++) {
    const c = ordered[i];
    const w = c.text.length * 5.6 + 6;
    const x1 = c.x + 5;
    const y1 = c.y - 7;
    const x2 = x1 + w;
    const y2 = c.y + 5;

    let collides = false;
    if (c.priority < 3) {
      for (let j = 0; j < placed.length; j++) {
        const b = placed[j];
        if (x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]) {
          collides = true;
          break;
        }
      }
    }

    if (!collides) {
      placed.push([x1, y1, x2, y2]);
      visibleIds.add(c.id);
    }
  }

  return visibleIds;
}

export interface ProjectedCityHit<T = unknown> {
  city: T;
  x: number;
  y: number;
  priority: number;
}

/**
 * Finds the nearest projected city marker within `maxRadiusPx` of a logical map point `(x, y)`.
 * Higher-priority markers (selected/pinned) win ties cleanly within the hit radius.
 */
export function findNearestCityAtPoint<T>(
  projected: Array<ProjectedCityHit<T>>,
  x: number,
  y: number,
  maxRadiusPx = 11
): T | null {
  const maxDistSq = maxRadiusPx * maxRadiusPx;
  let best: ProjectedCityHit<T> | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < projected.length; i++) {
    const item = projected[i];
    const dx = item.x - x;
    const dy = item.y - y;
    const distSq = dx * dx + dy * dy;
    if (distSq > maxDistSq) continue;
    const score = distSq - item.priority * 6;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return best ? best.city : null;
}
