import test from 'node:test';
import assert from 'node:assert/strict';
import type { Feature, Polygon } from 'geojson';
import {
  buildCountryHitIndex,
  computeOrbitalTicks,
  computeStageFitTransform,
  computeSunLightDirection,
  findCountryAtPoint,
  findNearestCityAtPoint,
  generateStarfield,
  quantizeSolarBucketMs,
  selectVisibleCityLabels,
} from './globeGraphics';

test('computeSunLightDirection centers focal point when subsolar matches camera center', () => {
  const light = computeSunLightDirection({ lat: 20, lon: 15 }, [-15, -20, 0]);
  assert.ok(Math.abs(light.x) < 1e-6);
  assert.ok(Math.abs(light.y) < 1e-6);
  assert.ok(light.z > 0.99);
  assert.equal(light.fxPercent, 50);
  assert.equal(light.fyPercent, 50);
  assert.equal(light.frontLitFactor, 1);
});

test('computeSunLightDirection shifts focal point toward east/west sun azimuth', () => {
  const eastSun = computeSunLightDirection({ lat: 0, lon: 45 }, [0, 0, 0]);
  assert.ok(eastSun.x > 0.5);
  assert.ok(eastSun.fxPercent > 65);

  const backSun = computeSunLightDirection({ lat: 0, lon: 180 }, [0, 0, 0]);
  assert.ok(backSun.z < -0.9);
  assert.equal(backSun.frontLitFactor, 0);
});

test('generateStarfield returns deterministic stars within viewport bounds', () => {
  const a = generateStarfield(80, 1200, 640);
  const b = generateStarfield(80, 1200, 640);
  assert.deepEqual(a, b);
  assert.equal(a.length, 80);
  for (const s of a) {
    assert.ok(s.x >= 0 && s.x <= 1200);
    assert.ok(s.y >= 0 && s.y <= 640);
    assert.ok(s.r > 0 && s.opacity > 0);
  }
});

test('computeOrbitalTicks generates 24 radial ticks at 15-degree intervals', () => {
  const ticks = computeOrbitalTicks(600, 320, 280, 15);
  assert.equal(ticks.length, 24);
  assert.equal(ticks.filter((t) => t.major).length, 4);
});

test('quantizeSolarBucketMs stabilizes 1-second ticks into 15-second buckets', () => {
  const t0 = Date.UTC(2026, 11, 1, 12, 0, 1);
  const t14 = Date.UTC(2026, 11, 1, 12, 0, 14);
  const t16 = Date.UTC(2026, 11, 1, 12, 0, 16);
  assert.equal(quantizeSolarBucketMs(t0), quantizeSolarBucketMs(t14));
  assert.notEqual(quantizeSolarBucketMs(t14), quantizeSolarBucketMs(t16));
});

test('buildCountryHitIndex & findCountryAtPoint match standard and antimeridian polygons', () => {
  const rectCountry: Feature<Polygon, { name: string }> = {
    type: 'Feature',
    id: 'R1',
    properties: { name: 'Testland' },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-10, 10],
          [-10, 30],
          [10, 30],
          [10, 10],
          [-10, 10],
        ],
      ],
    },
  };
  const antimeridianCountry: Feature<Polygon, { name: string }> = {
    type: 'Feature',
    id: 'A1',
    properties: { name: 'Pacific Isles' },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [175, -15],
          [175, -5],
          [-175, -5],
          [-175, -15],
          [175, -15],
        ],
      ],
    },
  };

  const index = buildCountryHitIndex([rectCountry, antimeridianCountry]);
  assert.equal(findCountryAtPoint(index, 0, 20)?.name, 'Testland');
  assert.equal(findCountryAtPoint(index, 40, 20), null);
  assert.equal(findCountryAtPoint(index, 178, -10)?.name, 'Pacific Isles');
  assert.equal(findCountryAtPoint(index, -178, -10)?.name, 'Pacific Isles');
});

test('computeStageFitTransform matches SVG preserveAspectRatio xMidYMid meet', () => {
  const wide = computeStageFitTransform(1200, 800, 1200, 640);
  assert.equal(wide.scale, 1);
  assert.equal(wide.offsetX, 0);
  assert.equal(wide.offsetY, 80);

  const tall = computeStageFitTransform(600, 640, 1200, 640);
  assert.equal(tall.scale, 0.5);
  assert.equal(tall.offsetX, 0);
  assert.equal(tall.offsetY, 160);
});

test('selectVisibleCityLabels hides overlapping lower-priority labels while keeping higher priority', () => {
  const visible = selectVisibleCityLabels([
    { id: 'berlin', x: 615, y: 200, text: 'Berlin', priority: 1 },
    { id: 'london', x: 600, y: 200, text: 'London', priority: 3 },
    { id: 'tokyo', x: 950, y: 240, text: 'Tokyo', priority: 2 },
  ]);
  assert.equal(visible.has('london'), true);
  assert.equal(visible.has('berlin'), false);
  assert.equal(visible.has('tokyo'), true);
});

test('findNearestCityAtPoint returns closest city within radius and favors higher priority near ties', () => {
  const cities = [
    { city: 'Newark', x: 202, y: 150, priority: 1 },
    { city: 'New York', x: 205, y: 150, priority: 3 },
    { city: 'Boston', x: 240, y: 135, priority: 1 },
  ];
  assert.equal(findNearestCityAtPoint(cities, 203, 150, 11), 'New York');
  assert.equal(findNearestCityAtPoint(cities, 241, 136, 11), 'Boston');
  assert.equal(findNearestCityAtPoint(cities, 400, 400, 11), null);
});
